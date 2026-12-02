import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { User } from './entities';

@WebSocketGateway({ cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private jwt: JwtService,
    @InjectRepository(User) private users: Repository<User>,
  ) {}

  // Connexion refusée sans jeton valide ; tous les profils connectés reçoivent les données en direct
  async handleConnection(client: Socket) {
    try {
      const id = this.jwt.verify(String(client.handshake.auth?.token ?? '')).sub;
      if (typeof id !== 'number') throw new Error('jeton invalide');
      const user = await this.users.findOne({ where: { id } });
      if (!user) throw new Error('compte inconnu');
    } catch {
      client.disconnect(true);
    }
  }

  emitReading(data: { room: string; type: string; value: number; at: Date }) {
    this.server.emit('reading', data);
  }

  emitAlert(data: {
    category: string;
    room: string | null;
    type: string;
    value: number;
    message: string;
  }) {
    this.server.emit('alert', data);
  }

  emitParking(data: {
    code: string;
    name: string;
    capacity: number;
    occupied: number;
    free: number;
  }) {
    this.server.emit('parking', data);
  }
}