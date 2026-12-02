import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('rooms')
export class Room {
  @PrimaryGeneratedColumn()
  id: number;

  // Identifiant utilisé dans les topics MQTT, ex. "salle-101"
  @Column({ unique: true })
  code: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  building?: string;

  // Nombre de places assises
  @Column({ type: 'int', nullable: true })
  capacity?: number;

  @OneToMany(() => Sensor, (sensor) => sensor.room)
  sensors: Sensor[];
}

@Entity('sensors')
@Unique(['room', 'type'])
export class Sensor {
  @PrimaryGeneratedColumn()
  id: number;

  // "temp", "hum", "energy", "light", "presence"...
  @Column()
  type: string;

  @ManyToOne(() => Room, (room) => room.sensors, { onDelete: 'CASCADE' })
  room: Room;
}

@Entity('readings')
export class Reading {
  @PrimaryGeneratedColumn()
  id: number;

  @Column('float')
  value: number;

  @ManyToOne(() => Sensor, { onDelete: 'CASCADE' })
  sensor: Sensor;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('alerts')
export class Alert {
  @PrimaryGeneratedColumn()
  id: number;

  // "room" (température, humidité), "energy" (consommation, gaspillage), "parking"
  @Column({ default: 'room' })
  category: string;

  @Column()
  type: string;

  @Column('float')
  value: number;

  @Column()
  message: string;

  // Vide pour les alertes de stationnement
  @ManyToOne(() => Room, { onDelete: 'CASCADE', nullable: true })
  room?: Room;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('parking_zones')
export class ParkingZone {
  @PrimaryGeneratedColumn()
  id: number;

  // Identifiant utilisé dans les topics MQTT, ex. "parking-nord"
  @Column({ unique: true })
  code: string;

  @Column()
  name: string;

  @Column({ type: 'int', default: 50 })
  capacity: number;

  // Nombre de places occupées
  @Column({ type: 'int', default: 0 })
  occupied: number;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ unique: true })
  email: string;

  @Column()
  passwordHash: string;

  // 'student', 'teacher', 'admin' (personnel administratif) ou 'technician'
  @Column({ default: 'student' })
  role: string;

  @CreateDateColumn()
  createdAt: Date;
}

// Équipements du campus (projecteurs, climatiseurs, capteurs...) et leur état
@Entity('equipment')
export class Equipment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  // 'projector', 'aircon', 'light', 'sensor', 'computer', 'audio', 'other'
  @Column({ default: 'other' })
  type: string;

  // Salle ou lieu (texte libre, ex. "B07 01")
  @Column()
  room: string;

  // 'ok' (fonctionnel), 'fault' (en panne) ou 'maintenance'
  @Column({ default: 'ok' })
  status: string;

  @Column({ type: 'varchar', nullable: true })
  description: string | null;

  // Nom de la personne qui a signalé ou modifié l'équipement en dernier
  @Column({ type: 'varchar', nullable: true })
  reportedBy: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}