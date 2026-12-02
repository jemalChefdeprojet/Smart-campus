import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  Delete,
  ExecutionContext,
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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { Repository } from 'typeorm';
import { User } from './entities';

// ---------- Profils et droits ----------

export type Role = 'student' | 'teacher' | 'admin' | 'technician';
const ROLES: Role[] = ['student', 'teacher', 'admin', 'technician'];
const ROLE_LABELS: Record<Role, string> = {
  student: 'Étudiant',
  teacher: 'Enseignant',
  admin: 'Personnel administratif',
  technician: 'Technicien',
};
const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && (ROLES as string[]).includes(value);

// Matrice des droits : [méthode, chemin, profils autorisés].
// Une route absente de cette liste est ouverte à tout compte connecté.
const ACCESS: [string, RegExp, Role[]][] = [
  ['GET', /^\/overview/, ['admin']], // tableau de bord administratif
  ['*', /^\/users/, ['admin']], // gestion des comptes
  ['PATCH', /^\/rooms\//, ['admin']],
  ['PUT', /^\/parking\//, ['admin']],
  ['*', /^\/equipment/, ['admin', 'technician']], // pannes : technicien et administration
  // Alertes et énergie : lisibles par tous les profils connectés
];

// ---------- Mots de passe (scrypt est intégré à Node.js) ----------

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// ---------- Garde : jeton valide + profil autorisé ----------

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwt: JwtService,
    @InjectRepository(User) private users: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header: string = request.headers['authorization'] ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';

    let id: unknown;
    try {
      id = this.jwt.verify(token).sub;
    } catch {
      throw new UnauthorizedException('Connexion requise');
    }
    if (typeof id !== 'number') throw new UnauthorizedException('Connexion requise');

    // Le profil est relu en base : un changement de rôle s'applique immédiatement
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new UnauthorizedException('Compte introuvable');
    request.user = { id: user.id, email: user.email, name: user.name, role: user.role };

    for (const [method, pattern, roles] of ACCESS) {
      if ((method === '*' || method === request.method) && pattern.test(request.path)) {
        if (!roles.includes(user.role as Role)) {
          throw new ForbiddenException("Votre profil n'a pas accès à cette ressource");
        }
      }
    }
    return true;
  }
}

// ---------- Comptes ----------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readAccount(body: { name?: string; email?: string; password?: string }) {
  const name = (body.name ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const password = body.password ?? '';
  if (!name) throw new BadRequestException('Le nom est obligatoire');
  if (!EMAIL_RE.test(email)) throw new BadRequestException("L'adresse e-mail n'est pas valide");
  if (password.length < 6) {
    throw new BadRequestException('Le mot de passe doit contenir au moins 6 caractères');
  }
  return { name, email, password };
}

const publicUser = (u: User) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  createdAt: u.createdAt,
});

@Controller('auth')
export class AuthController {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    private jwt: JwtService,
  ) {}

  // Inscription libre : réservée aux étudiants. Les autres profils sont créés par un administrateur.
  @Post('register')
  async register(@Body() body: { name?: string; email?: string; password?: string }) {
    const { name, email, password } = readAccount(body);
    if (await this.users.findOne({ where: { email } })) {
      throw new ConflictException('Un compte existe déjà avec cet e-mail');
    }
    const user = await this.users.save(
      this.users.create({ name, email, passwordHash: hashPassword(password), role: 'student' }),
    );
    return this.session(user);
  }

  @Post('login')
  async login(@Body() body: { email?: string; password?: string; profile?: string }) {
    const email = (body.email ?? '').trim().toLowerCase();
    const user = await this.users.findOne({ where: { email } });
    if (!user || !verifyPassword(body.password ?? '', user.passwordHash)) {
      throw new UnauthorizedException('E-mail ou mot de passe incorrect');
    }
    // Le profil choisi sur l'écran de connexion doit correspondre à celui du compte
    if (body.profile && body.profile !== user.role) {
      const label = isRole(body.profile) ? ROLE_LABELS[body.profile] : body.profile;
      throw new ForbiddenException(`Ce compte n'est pas un compte « ${label} »`);
    }
    return this.session(user);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() req: { user: { id: number; name: string; email: string; role: string } }) {
    return req.user;
  }

  private session(user: User) {
    return { token: this.jwt.sign({ sub: user.id }), user: publicUser(user) };
  }
}

// Gestion des comptes : réservée au personnel administratif (voir la matrice ACCESS)
@UseGuards(AuthGuard)
@Controller('users')
export class UsersController {
  constructor(@InjectRepository(User) private users: Repository<User>) {}

  @Get()
  async list() {
    return (await this.users.find({ order: { createdAt: 'DESC' } })).map(publicUser);
  }

  @Post()
  async create(@Body() body: { name?: string; email?: string; password?: string; role?: string }) {
    const { name, email, password } = readAccount(body);
    const role = body.role;
    if (!isRole(role)) throw new BadRequestException('Profil invalide');
    if (await this.users.findOne({ where: { email } })) {
      throw new ConflictException('Un compte existe déjà avec cet e-mail');
    }
    const user = await this.users.save(
      this.users.create({ name, email, passwordHash: hashPassword(password), role }),
    );
    return publicUser(user);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: { role?: string; name?: string; password?: string },
  ) {
    const user = await this.find(id);
    if (body.role !== undefined) {
      const role = body.role;
      if (!isRole(role)) throw new BadRequestException('Profil invalide');
      if (user.role === 'admin' && role !== 'admin') await this.assertAnotherAdmin();
      user.role = role;
    }
    if (body.name !== undefined && body.name.trim()) user.name = body.name.trim();
    if (body.password !== undefined) {
      if (body.password.length < 6) {
        throw new BadRequestException('Le mot de passe doit contenir au moins 6 caractères');
      }
      user.passwordHash = hashPassword(body.password);
    }
    return publicUser(await this.users.save(user));
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: { user: { id: number } }) {
    const user = await this.find(id);
    if (user.id === req.user.id) {
      throw new BadRequestException('Vous ne pouvez pas supprimer votre propre compte');
    }
    if (user.role === 'admin') await this.assertAnotherAdmin();
    await this.users.remove(user);
    return { deleted: true };
  }

  private async find(id: string) {
    const userId = Number(id);
    if (!Number.isInteger(userId)) throw new BadRequestException('Identifiant invalide');
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Compte introuvable');
    return user;
  }

  // Empêche de supprimer ou de rétrograder le dernier administrateur
  private async assertAnotherAdmin() {
    if ((await this.users.count({ where: { role: 'admin' } })) <= 1) {
      throw new BadRequestException('Il doit rester au moins un administrateur');
    }
  }
}

// Crée un premier administrateur s'il n'y en a aucun
@Injectable()
export class AdminSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminSeeder.name);

  constructor(@InjectRepository(User) private users: Repository<User>) {}

  async onApplicationBootstrap() {
    if ((await this.users.count({ where: { role: 'admin' } })) > 0) return;

    const email = (process.env.ADMIN_EMAIL ?? 'admin@campus.local').toLowerCase();
    const password = process.env.ADMIN_PASSWORD ?? 'Admin@2026';
    const existing = await this.users.findOne({ where: { email } });
    if (existing) {
      existing.role = 'admin';
      await this.users.save(existing);
    } else {
      await this.users.save(
        this.users.create({
          name: 'Administrateur',
          email,
          passwordHash: hashPassword(password),
          role: 'admin',
        }),
      );
    }
    this.logger.warn(`Administrateur : ${email} (mot de passe par défaut si ADMIN_PASSWORD n'est pas défini)`);
  }
}