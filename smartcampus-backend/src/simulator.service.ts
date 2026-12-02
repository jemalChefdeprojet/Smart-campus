import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { Alert, Reading } from './entities';
import { MqttService } from './mqtt.service';

// Simulateur de capteurs intégré au backend.
// Actif seulement si la variable SIMULATOR vaut "internal" (cas de l'hébergement en ligne,
// où il n'y a ni broker MQTT ni ordinateur qui envoie les mesures).

const TICK_MS = 15000; // une série de mesures toutes les 15 secondes
const KEEP_READINGS_MS = 24 * 3600 * 1000; // les statistiques utilisent les dernières 24 h
const KEEP_ALERTS_MS = 3 * 24 * 3600 * 1000;

type SimRoom = {
  code: string;
  baseTemp: number;
  power: number; // consommation quand la salle est occupée (W)
  temp: number;
  hum: number;
  presence: 0 | 1;
  light: 0 | 1;
  heat: number; // ticks restants d'une période de forte chaleur
};

const newRoom = (code: string, baseTemp: number, power: number): SimRoom => ({
  code,
  baseTemp,
  power,
  temp: baseTemp,
  hum: 50,
  presence: Math.random() < 0.5 ? 1 : 0,
  light: 0,
  heat: 0,
});

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

@Injectable()
export class SimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SimulatorService.name);
  private timers: NodeJS.Timeout[] = [];

  private rooms: SimRoom[] = [
    newRoom('b07-01', 23.5, 900),
    newRoom('b07-02', 24, 800),
    newRoom('b07-03', 23, 700),
    newRoom('amphi', 26, 2200),
  ];
  private parking = [
    { code: 'parking-nord', capacity: 40, occupied: 24 },
    { code: 'parking-sud', capacity: 25, occupied: 15 },
  ];

  constructor(
    private mqtt: MqttService,
    @InjectRepository(Reading) private readings: Repository<Reading>,
    @InjectRepository(Alert) private alerts: Repository<Alert>,
  ) {}

  onModuleInit() {
    if (process.env.SIMULATOR !== 'internal') return;

    this.logger.log(`Simulateur intégré actif (une série de mesures toutes les ${TICK_MS / 1000} s)`);
    this.timers.push(setTimeout(() => this.tick(), 3000));
    this.timers.push(setInterval(() => this.tick(), TICK_MS));

    // Nettoyage des anciennes mesures : garde la base légère (offre gratuite limitée en taille)
    this.timers.push(setTimeout(() => this.cleanup(), 20000));
    this.timers.push(setInterval(() => this.cleanup(), 3600 * 1000));
  }

  onModuleDestroy() {
    this.timers.forEach((t) => clearInterval(t));
  }

  private publish(topic: string, value: number) {
    this.mqtt.ingest(topic, JSON.stringify({ value }));
  }

  private tick() {
    for (const r of this.rooms) {
      // Présence : change de temps en temps
      if (Math.random() < 0.12) {
        r.presence = r.presence === 1 ? 0 : 1;
        // Parfois la lumière reste allumée dans une salle vide (gaspillage détecté)
        r.light = r.presence === 1 ? 1 : Math.random() < 0.35 ? 1 : 0;
      } else if (r.presence === 1) {
        r.light = 1;
      } else if (r.light === 1 && Math.random() < 0.5) {
        r.light = 0;
      }

      // Épisode de forte chaleur, rare
      if (r.heat === 0 && Math.random() < 0.015) r.heat = 4;
      const target = r.baseTemp + (r.presence === 1 ? 3 : 0) + (r.heat > 0 ? 5 : 0);
      if (r.heat > 0) r.heat -= 1;
      r.temp = clamp(r.temp + (target - r.temp) * 0.25 + rand(-0.4, 0.4), 15, 40);
      r.hum = clamp(r.hum + (50 - r.hum) * 0.1 + rand(-2, 2), 30, 90);

      // Consommation : forte si occupée, faible sinon, avec de rares pics
      let watts = (r.presence === 1 ? r.power : r.power * 0.15) * rand(0.9, 1.1);
      if (Math.random() < 0.01) watts = 3300 + rand(0, 400);

      this.publish(`campus/${r.code}/temp`, round1(r.temp));
      this.publish(`campus/${r.code}/hum`, round1(r.hum));
      this.publish(`campus/${r.code}/energy`, Math.round(watts));
      this.publish(`campus/${r.code}/presence`, r.presence);
      this.publish(`campus/${r.code}/light`, r.light);
    }

    for (const p of this.parking) {
      p.occupied = clamp(p.occupied + Math.round(rand(-4, 5)), 5, p.capacity);
      this.publish(`parking/${p.code}/occupied`, p.occupied);
    }
  }

  private async cleanup() {
    try {
      const readings = await this.readings.delete({
        createdAt: LessThan(new Date(Date.now() - KEEP_READINGS_MS)),
      });
      const alerts = await this.alerts.delete({
        createdAt: LessThan(new Date(Date.now() - KEEP_ALERTS_MS)),
      });
      this.logger.log(
        `Nettoyage : ${readings.affected ?? 0} mesures et ${alerts.affected ?? 0} alertes anciennes supprimées`,
      );
    } catch (err) {
      this.logger.error(`Nettoyage impossible : ${(err as Error).message}`);
    }
  }
}