import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthGuard } from './auth';
import { Equipment } from './entities';

const STATUSES = ['ok', 'fault', 'maintenance'];

type AuthedRequest = { user: { id: number; name: string; role: string } };

// Réservé au technicien et à l'administration (voir la matrice ACCESS dans auth.ts)
@UseGuards(AuthGuard)
@Controller('equipment')
export class EquipmentController {
  constructor(@InjectRepository(Equipment) private equipment: Repository<Equipment>) {}

  // Les pannes d'abord, puis la maintenance, puis les équipements fonctionnels
  @Get()
  async list() {
    const rank: Record<string, number> = { fault: 0, maintenance: 1, ok: 2 };
    const items = await this.equipment.find({ order: { updatedAt: 'DESC' } });
    return items.sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3));
  }

  // Signaler un équipement (par défaut : en panne)
  @Post()
  async create(
    @Body()
    body: { name?: string; type?: string; room?: string; status?: string; description?: string },
    @Req() req: AuthedRequest,
  ) {
    const name = (body.name ?? '').trim();
    const room = (body.room ?? '').trim();
    if (!name) throw new BadRequestException("Le nom de l'équipement est obligatoire");
    if (!room) throw new BadRequestException('La salle ou le lieu est obligatoire');
    const status = body.status ?? 'fault';
    if (!STATUSES.includes(status)) throw new BadRequestException('Statut invalide');

    const item = this.equipment.create({
      name,
      room,
      type: (body.type ?? 'other').trim() || 'other',
      status,
      description: (body.description ?? '').trim() || null,
      reportedBy: req.user.name,
    });
    return this.equipment.save(item);
  }

  // Changer l'état (en panne, maintenance, réparé) ou la description
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: { status?: string; description?: string },
    @Req() req: AuthedRequest,
  ) {
    const item = await this.find(id);
    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) throw new BadRequestException('Statut invalide');
      item.status = body.status;
    }
    if (body.description !== undefined) item.description = body.description.trim() || null;
    item.reportedBy = req.user.name;
    return this.equipment.save(item);
  }

  // Suppression : administration uniquement
  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    if (req.user.role !== 'admin') {
      throw new ForbiddenException("Seule l'administration peut supprimer un équipement");
    }
    await this.equipment.remove(await this.find(id));
    return { deleted: true };
  }

  private async find(id: string) {
    const itemId = Number(id);
    if (!Number.isInteger(itemId)) throw new BadRequestException('Identifiant invalide');
    const item = await this.equipment.findOne({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Équipement introuvable');
    return item;
  }
}

// Ajoute quelques équipements d'exemple au premier démarrage (table vide)
@Injectable()
export class EquipmentSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(EquipmentSeeder.name);

  constructor(@InjectRepository(Equipment) private equipment: Repository<Equipment>) {}

  async onApplicationBootstrap() {
    if ((await this.equipment.count()) > 0) return;

    const samples: Partial<Equipment>[] = [
      {
        name: 'Projecteur vidéo',
        type: 'projector',
        room: 'B07 01',
        status: 'fault',
        description: 'Image floue : la lampe est à remplacer',
      },
      {
        name: 'Climatiseur',
        type: 'aircon',
        room: 'B07 02',
        status: 'fault',
        description: 'Ne refroidit plus et fuite d’eau',
      },
      {
        name: 'Système audio',
        type: 'audio',
        room: 'Amphi',
        status: 'fault',
        description: 'Aucun son sur le micro sans fil',
      },
      {
        name: 'Éclairage du couloir',
        type: 'light',
        room: 'B07 01',
        status: 'maintenance',
        description: 'Remplacement des néons prévu demain',
      },
      { name: 'Capteur de température', type: 'sensor', room: 'B07 03', status: 'ok' },
      { name: 'Ordinateur enseignant', type: 'computer', room: 'B07 03', status: 'ok' },
      { name: 'Capteur de présence', type: 'sensor', room: 'Amphi', status: 'ok' },
      { name: 'Barrière du parking', type: 'other', room: 'Parking', status: 'ok' },
    ];

    await this.equipment.save(
      samples.map((s) =>
        this.equipment.create({ description: null, reportedBy: 'Maintenance', ...s }),
      ),
    );
    this.logger.log(`${samples.length} équipements d'exemple ajoutés`);
  }
}