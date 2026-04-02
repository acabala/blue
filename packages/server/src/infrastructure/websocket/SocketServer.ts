import { Server as IOServer } from 'socket.io';
import type { Server as HTTPServer } from 'http';

export interface SessionUpdatedPayload {
  sessionId: string;
  status: string;
  step: number;
  currentState: Record<string, unknown>;
}

export interface SessionLogEntryPayload {
  sessionId: string;
  epoch: number;
  entryId: string | null;
  stateBefore: Record<string, unknown>;
  stateAfter: Record<string, unknown>;
  triggeredEvents: Record<string, unknown>[] | null;
}

export class SocketServer {
  private io: IOServer;

  constructor(httpServer: HTTPServer) {
    this.io = new IOServer(httpServer, {
      cors: { origin: '*' },
    });

    this.io.on('connection', (socket) => {
      socket.on('subscribe:group', ({ documentGroupId }: { documentGroupId: string }) => {
        void socket.join(`group:${documentGroupId}`);
      });
      socket.on('unsubscribe:group', ({ documentGroupId }: { documentGroupId: string }) => {
        void socket.leave(`group:${documentGroupId}`);
      });
    });
  }

  emitSessionUpdated(documentGroupId: string, payload: SessionUpdatedPayload): void {
    this.io.to(`group:${documentGroupId}`).emit('session:updated', payload);
  }

  emitSessionLogEntry(documentGroupId: string, payload: SessionLogEntryPayload): void {
    this.io.to(`group:${documentGroupId}`).emit('session:log-entry', payload);
  }
}
