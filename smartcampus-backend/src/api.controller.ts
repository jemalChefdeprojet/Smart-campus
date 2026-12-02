import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { AuthGuard } from './auth';
import { Alert, ParkingZone, Reading, Room } from './entities';

const round = (n: number) => Math.round(n * 10) / 10;

// Toutes les routes de ce contrôleur exigent une connexion
@UseGuards(AuthGuard)
@Controller()
export class ApiController {
  constructor(
    @InjectRepository(Room) private rooms: Repository<Room>,
    @InjectRepository(Reading) private readings: Repository<Reading>,
    @InjectRepository(Alert) private alerts: Repository<Alert>,
    @InjectRepository(ParkingZone) private zones: Repository<ParkingZone>,
  ) {}

  // ---------- Vue d'ensemble ----------

  @Get('overview')
  async overview() {
    const rooms = await this.latestByRoom();
    const withPresence = rooms.filter((r) => 'presence' in r.values);
    const occupiedRooms = withPresence.filter((r) => r.values.presence === 1).length;

    const temps = rooms.filter((r) => 'temp' in r.values).map((r) => r.values.temp);
    const avgTemp = temps.length ? round(temps.reduce((a, b) => a + b, 0) / temps.length) : null;
    const energyNowW = Math.round(rooms.reduce((sum, r) => sum + (r.values.energy ?? 0), 0));

    const zones = await this.zones.find();
    const capacity = zones.reduce((sum, z) => sum + z.capacity, 0);
    const occupied = zones.reduce((sum, z) => sum + z.occupied, 0);

    const alertsLastHour = await this.alerts.count({
      where: { createdAt: MoreThan(new Date(Date.now() - 3600 * 1000)) },
    });

    return {
      rooms: {
        total: rooms.length,
        occupied: occupiedRooms,
        free: withPresence.length - occupiedRooms,
      },
      avgTemp,
      energyNowW,
      parking: { capacity, occupied, free: Math.max(0, capacity - occupied) },
      alertsLastHour,
    };
  }

  // ---------- Salles ----------

  @Get('rooms')
  findRooms() {
    return this.rooms.find({ relations: { sensors: true }, order: { code: 'ASC' } });
  }

  // Dernière valeur de chaque capteur, par salle
  @Get('rooms/latest')
  latest() {
    return this.latestByRoom();
  }

  // Salles libres (capteur de présence à 0)
  @Get('rooms/free')
  async freeRooms() {
    const rooms = await this.latestByRoom();
    return rooms.filter((r) => r.values.presence === 0);
  }

  // Renomme une salle, indique le bâtiment ou le nombre de places
  @Patch('rooms/:code')
  async updateRoom(
    @Param('code') code: string,
    @Body() body: { name?: string; building?: string; capacity?: number },
  ) {
    const room = await this.rooms.findOne({ where: { code } });
    if (!room) throw new NotFoundException(`Salle ${code} introuvable`);
    if (body.name !== undefined) room.name = body.name;
    if (body.building !== undefined) room.building = body.building;
    if (body.capacity !== undefined) room.capacity = Number(body.capacity);
    return this.rooms.save(room);
  }

  // Historique des mesures d'une salle (filtre optionnel : ?type=temp)
  @Get('rooms/:code/readings')
  roomReadings(
    @Param('code') code: string,
    @Query('type') type?: string,
    @Query('limit') limit = '50',
  ) {
    return this.readings.find({
      where: { sensor: { room: { code }, type } },
      relations: { sensor: true },
      order: { createdAt: 'DESC' },
      take: Math.min(Number(limit) || 50, 500),
    });
  }

  // ---------- Énergie ----------

  // Consommation par salle sur les N dernières heures (?hours=24)
  @Get('energy/summary')
  async energySummary(@Query('hours') hours = '24') {
    const h = Math.min(Math.max(Number(hours) || 24, 1), 168);
    const since = new Date(Date.now() - h * 3600 * 1000);

    const rows = await this.readings
      .createQueryBuilder('r')
      .innerJoin('r.sensor', 's')
      .innerJoin('s.room', 'room')
      .select('room.code', 'roomCode')
      .addSelect('AVG(r.value)', 'avg')
      .addSelect('MAX(r.value)', 'max')
      .addSelect('COUNT(*)', 'count')
      .where('s.type = :type', { type: 'energy' })
      .andWhere('r.createdAt > :since', { since })
      .groupBy('room.code')
      .orderBy('room.code', 'ASC')
      .getRawMany<{ roomCode: string; avg: string; max: string; count: string }>();

    const latest = await this.latestByRoom();
    const nowW = latest.reduce((sum, r) => sum + (r.values.energy ?? 0), 0);

    return {
      hours: h,
      nowW: Math.round(nowW),
      rooms: rows.map((r) => ({
        room: r.roomCode,
        avgW: round(Number(r.avg)),
        maxW: Number(r.max),
        samples: Number(r.count),
      })),
    };
  }

  // ---------- Stationnement ----------

  @Get('parking')
  async parking() {
    const zones = (await this.zones.find({ order: { code: 'ASC' } })).map((z) =>
      this.withFree(z),
    );
    const capacity = zones.reduce((sum, z) => sum + z.capacity, 0);
    const occupied = zones.reduce((sum, z) => sum + z.occupied, 0);
    return { capacity, occupied, free: Math.max(0, capacity - occupied), zones };
  }

  // Crée ou modifie une zone (nom, capacité)
  @Put('parking/:code')
  async upsertZone(
    @Param('code') code: string,
    @Body() body: { name?: string; capacity?: number },
  ) {
    let zone = await this.zones.findOne({ where: { code } });
    if (!zone) {
      zone = this.zones.create({ code, name: code, capacity: 50, occupied: 0 });
    }
    if (body.name !== undefined) zone.name = body.name;
    if (body.capacity !== undefined) zone.capacity = Number(body.capacity);
    zone = await this.zones.save(zone);
    return this.withFree(zone);
  }

  // ---------- Alertes ----------

  // Filtre optionnel : ?category=room | energy | parking
  @Get('alerts')
  findAlerts(@Query('category') category?: string) {
    return this.alerts.find({
      where: category ? { category } : {},
      relations: { room: true },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  // ---------- Outils internes ----------

  private withFree(z: ParkingZone) {
    return {
      code: z.code,
      name: z.name,
      capacity: z.capacity,
      occupied: z.occupied,
      free: Math.max(0, z.capacity - z.occupied),
      updatedAt: z.updatedAt,
    };
  }

  private async latestByRoom() {
    const rooms = await this.rooms.find({
      relations: { sensors: true },
      order: { code: 'ASC' },
    });
    return Promise.all(
      rooms.map(async (room) => {
        const values: Record<string, number> = {};
        for (const sensor of room.sensors) {
          const last = await this.readings.findOne({
            where: { sensor: { id: sensor.id } },
            order: { id: 'DESC' },
          });
          if (last) values[sensor.type] = last.value;
        }
        return {
          code: room.code,
          name: room.name,
          building: room.building ?? null,
          capacity: room.capacity ?? null,
          values,
        };
      }),
    );
  }
}