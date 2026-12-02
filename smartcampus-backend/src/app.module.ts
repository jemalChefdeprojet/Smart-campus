import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiController } from './api.controller';
import { AdminSeeder, AuthController, UsersController } from './auth';
import { Alert, Equipment, ParkingZone, Reading, Room, Sensor, User } from './entities';
import { EquipmentController, EquipmentSeeder } from './equipment';
import { MqttService } from './mqtt.service';
import { RealtimeGateway } from './realtime.gateway';
import { SimulatorService } from './simulator.service';

const ENTITIES = [Room, Sensor, Reading, Alert, ParkingZone, User, Equipment];

// En ligne (Render + Neon) ou en test avec Neon : l'adresse complète de la base est dans DATABASE_URL.
// En local (Docker) : les variables DB_* ou les valeurs par défaut ci-dessous.
const DATABASE_URL = process.env.DATABASE_URL;

// Neon impose une connexion chiffrée : SSL est actif avec DATABASE_URL ou DB_SSL=true.
// En local avec Docker, il reste désactivé.
const USE_SSL = Boolean(DATABASE_URL) || process.env.DB_SSL === 'true';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      ...(DATABASE_URL
        ? { url: DATABASE_URL }
        : {
            host: process.env.DB_HOST ?? 'localhost',
            port: Number(process.env.DB_PORT ?? 5433),
            username: process.env.DB_USER ?? 'campus',
            password: process.env.DB_PASSWORD ?? 'campus',
            database: process.env.DB_NAME ?? 'smartcampus',
          }),
      ssl: USE_SSL ? { rejectUnauthorized: false } : false,
      entities: ENTITIES,
      synchronize: true, // pratique en développement : crée et met à jour les tables
    }),
    TypeOrmModule.forFeature(ENTITIES),
    JwtModule.register({
      global: true,
      // En ligne, définissez JWT_SECRET (long et secret) dans Render
      secret: process.env.JWT_SECRET ?? 'smartcampus-dev-secret-a-changer',
      signOptions: { expiresIn: 60 * 60 * 24 * 7 }, // 7 jours
    }),
  ],
  controllers: [ApiController, AuthController, UsersController, EquipmentController],
  providers: [
    MqttService,
    RealtimeGateway,
    AdminSeeder,
    EquipmentSeeder,
    SimulatorService,
  ],
})
export class AppModule {}