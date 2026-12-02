import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as mqtt from 'mqtt';
import { Repository } from 'typeorm';
import { Alert, ParkingZone, Reading, Room, Sensor } from './entities';
import { RealtimeGateway } from './realtime.gateway';

// Seuils maximum par type de capteur (à ajuster)
const MAX_THRESHOLDS: Record<string, number> = { temp: 30, hum: 80, energy: 3000 };
const LABELS: Record<string, string> = {
  temp: 'Température',
  hum: 'Humidité',
  energy: 'Consommation',
};
const UNITS: Record<string, string> = { temp: ' °C', hum: ' %', energy: ' W' };

// Délai minimum entre deux alertes identiques (évite de les répéter à chaque mesure)
const ALERT_COOLDOWN_MS = 30000;
const DEFAULT_PARKING_CAPACITY = 50;

// Noms affichés dans l'application (le code, lui, sert aux topics MQTT)
const ROOM_NAMES: Record<string, string> = {
  'b07-01': 'B07 01',
  'b07-02': 'B07 02',
  'b07-03': 'B07 03',
  amphi: 'Amphi',
  // anciens codes du simulateur local (scripts/simulate.js)
  'salle-101': 'B07 01',
  'salle-102': 'B07 02',
  'amphi-a': 'Amphi',
};
// Capacités des parkings (comme dans le simulateur d'origine)
const ZONE_CAPACITIES: Record<string, number> = { 'parking-nord': 40, 'parking-sud': 25 };
const ZONE_NAMES: Record<string, string> = {
  'parking-nord': 'Parking Nord',
  'parking-sud': 'Parking Sud',
};

@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttService.name);
  private client: mqtt.MqttClient;
  // File d'attente : traite les messages un par un (évite les doublons de salles)
  private queue: Promise<void> = Promise.resolve();
  // Dernières valeurs connues par salle (pour les règles croisées)
  private state = new Map<string, Record<string, number>>();
  // Date de la dernière alerte par clé (anti-répétition)
  private lastAlert = new Map<string, number>();

  constructor(
    @InjectRepository(Room) private rooms: Repository<Room>,
    @InjectRepository(Sensor) private sensors: Repository<Sensor>,
    @InjectRepository(Reading) private readings: Repository<Reading>,
    @InjectRepository(Alert) private alerts: Repository<Alert>,
    @InjectRepository(ParkingZone) private zones: Repository<ParkingZone>,
    private gateway: RealtimeGateway,
  ) {}

  onModuleInit() {
    // En ligne (Render), il n'y a pas de broker MQTT : le simulateur intégré envoie les mesures directement
    if (process.env.MQTT_DISABLED === 'true') {
      this.logger.log('MQTT désactivé : les mesures viennent du simulateur intégré');
      return;
    }

    this.client = mqtt.connect(process.env.MQTT_URL ?? 'mqtt://localhost:1883');

    this.client.on('connect', () => {
      this.logger.log('MQTT connecté');
      this.client.subscribe(['campus/+/+', 'parking/+/occupied']);
    });

    this.client.on('error', (err) => this.logger.error(`MQTT : ${err.message}`));

    this.client.on('message', (topic, payload) => this.ingest(topic, payload.toString()));
  }

  onModuleDestroy() {
    this.client?.end();
  }

  // Point d'entrée commun : messages MQTT ou simulateur intégré
  ingest(topic: string, payload: string) {
    this.queue = this.queue
      .then(() => this.handle(topic, payload))
      .catch((err) => this.logger.error(`Message ignoré (${topic}) : ${err.message}`));
  }

  // Topics attendus :
  //   campus/<salle>/<type>      ex. campus/salle-101/temp
  //   parking/<zone>/occupied    ex. parking/parking-nord/occupied
  // Payload : {"value": 24.5}
  private async handle(topic: string, raw: string) {
    const parts = topic.split('/');
    const value = this.parseValue(topic, raw);
    if (value === null) return;

    if (parts[0] === 'parking' && parts[1]) {
      await this.handleParking(parts[1], value);
    } else if (parts[0] === 'campus' && parts[1] && parts[2]) {
      await this.handleRoom(parts[1], parts[2], value);
    }
  }

  private parseValue(topic: string, raw: string): number | null {
    try {
      const value = Number(JSON.parse(raw).value);
      if (!Number.isNaN(value)) return value;
    } catch {
      // JSON invalide : traité ci-dessous
    }
    this.logger.warn(`Message invalide sur ${topic}`);
    return null;
  }

  // ---------- Salles : température, humidité, énergie, éclairage, présence ----------

  private async handleRoom(roomCode: string, type: string, value: number) {
    // Crée la salle et le capteur automatiquement au premier message
    let room = await this.rooms.findOne({ where: { code: roomCode } });
    if (!room) {
      room = await this.rooms.save(
        this.rooms.create({ code: roomCode, name: ROOM_NAMES[roomCode] ?? roomCode }),
      );
    }

    let sensor = await this.sensors.findOne({ where: { room: { id: room.id }, type } });
    if (!sensor) {
      sensor = await this.sensors.save(this.sensors.create({ room, type }));
    }

    const reading = await this.readings.save(this.readings.create({ sensor, value }));
    this.gateway.emitReading({ room: roomCode, type, value, at: reading.createdAt });

    const current = { ...(this.state.get(roomCode) ?? {}), [type]: value };
    this.state.set(roomCode, current);

    // Règle 1 : dépassement de seuil (température, humidité, consommation)
    const max = MAX_THRESHOLDS[type];
    if (max !== undefined && value > max) {
      const label = LABELS[type] ?? type;
      const unit = UNITS[type] ?? '';
      await this.raise({
        key: `${roomCode}:${type}`,
        room,
        category: type === 'energy' ? 'energy' : 'room',
        type,
        value,
        message: `${label} élevée (${value}${unit}) dans ${room.name}`,
      });
    }

    // Règle 2 : gaspillage d'énergie (éclairage allumé dans une salle vide)
    if ((type === 'light' || type === 'presence') && current.light === 1 && current.presence === 0) {
      await this.raise({
        key: `${roomCode}:waste`,
        room,
        category: 'energy',
        type: 'waste',
        value: 1,
        message: `Éclairage allumé sans présence dans ${room.name}`,
      });
    }
  }

  // ---------- Stationnement : nombre de places occupées par zone ----------

  private async handleParking(code: string, occupied: number) {
    let zone = await this.zones.findOne({ where: { code } });
    if (!zone) {
      zone = await this.zones.save(
        this.zones.create({
          code,
          name: ZONE_NAMES[code] ?? code,
          capacity: ZONE_CAPACITIES[code] ?? DEFAULT_PARKING_CAPACITY,
          occupied: 0,
        }),
      );
    }

    zone.occupied = Math.max(0, Math.round(occupied));
    zone = await this.zones.save(zone);

    const free = Math.max(0, zone.capacity - zone.occupied);
    this.gateway.emitParking({
      code,
      name: zone.name,
      capacity: zone.capacity,
      occupied: zone.occupied,
      free,
    });

    if (zone.occupied >= zone.capacity) {
      await this.raise({
        key: `parking:${code}`,
        room: null,
        category: 'parking',
        type: 'full',
        value: zone.occupied,
        message: `Parking ${zone.name} complet`,
      });
    }
  }

  // ---------- Alertes ----------

  private async raise(a: {
    key: string;
    room: Room | null;
    category: string;
    type: string;
    value: number;
    message: string;
  }) {
    const now = Date.now();
    if (now - (this.lastAlert.get(a.key) ?? 0) < ALERT_COOLDOWN_MS) return;
    this.lastAlert.set(a.key, now);

    await this.alerts.save(
      this.alerts.create({
        category: a.category,
        type: a.type,
        value: a.value,
        message: a.message,
        room: a.room ?? undefined,
      }),
    );
    this.gateway.emitAlert({
      category: a.category,
      room: a.room?.code ?? null,
      type: a.type,
      value: a.value,
      message: a.message,
    });
  }
}