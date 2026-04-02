import express, { type Express } from 'express';
import cors from 'cors';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { errorHandler } from './middleware/error-handler.js';
import { PgTimelineRepository } from '../db/repositories/PgTimelineRepository.js';
import { PgSessionRepository } from '../db/repositories/PgSessionRepository.js';
import { PgUserRepository } from '../db/repositories/PgUserRepository.js';
import { TimelineService } from '../../application/timeline/TimelineService.js';
import { SessionService } from '../../application/session/SessionService.js';
import { ProcessingService } from '../../application/session/ProcessingService.js';
import { AuthService } from '../../application/auth/AuthService.js';
import { createTimelineRoutes } from './routes/timeline.routes.js';
import { createSessionRoutes } from './routes/session.routes.js';
import { createAuthRoutes } from './routes/auth.routes.js';
import type { SocketServer } from '../websocket/SocketServer.js';

export function createApp(db: NodePgDatabase, socketServer?: SocketServer): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  const timelineRepo = new PgTimelineRepository(db);
  const sessionRepo = new PgSessionRepository(db);
  const userRepo = new PgUserRepository(db);

  const processingService = new ProcessingService(db, socketServer);
  const timelineService = new TimelineService(timelineRepo, processingService, sessionRepo);
  const sessionService = new SessionService(sessionRepo, timelineRepo);
  const authService = new AuthService(userRepo);

  app.get('/api/health', (_req, res) => { res.json({ status: 'ok' }); });
  app.use('/api/auth', createAuthRoutes(authService));
  app.use('/api/timelines', createTimelineRoutes(timelineService, sessionService));
  app.use('/api/sessions', createSessionRoutes(sessionService, processingService));

  app.use(errorHandler);

  return app;
}
