import express, { type Express } from 'express';
import cors from 'cors';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { errorHandler } from './middleware/error-handler.js';
import { PgTimelineRepository } from '../db/repositories/PgTimelineRepository.js';
import { PgSessionRepository } from '../db/repositories/PgSessionRepository.js';
import { TimelineService } from '../../application/timeline/TimelineService.js';
import { SessionService } from '../../application/session/SessionService.js';
import { ProcessingService } from '../../application/session/ProcessingService.js';
import { createTimelineRoutes } from './routes/timeline.routes.js';
import { createSessionRoutes } from './routes/session.routes.js';

export function createApp(db: NodePgDatabase): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  // Repositories
  const timelineRepo = new PgTimelineRepository(db);
  const sessionRepo = new PgSessionRepository(db);

  // Core services
  const processingService = new ProcessingService(db);
  const timelineService = new TimelineService(timelineRepo, processingService, sessionRepo);
  const sessionService = new SessionService(sessionRepo, timelineRepo);

  // Routes
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/timelines', createTimelineRoutes(timelineService, sessionService));
  app.use('/api/sessions', createSessionRoutes(sessionService, processingService));

  app.use(errorHandler);

  return app;
}
