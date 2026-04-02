import { Router } from 'express';
import { StartSessionSchema } from '@blue-challenge/shared';
import { AppError } from '../middleware/error-handler.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import type { SessionService } from '../../../application/session/SessionService.js';
import type { ProcessingService } from '../../../application/session/ProcessingService.js';

export function createSessionRoutes(
  sessionService: SessionService,
  processingService: ProcessingService,
): Router {
  const router = Router();

  router.use(authMiddleware);

  // POST /api/sessions/start — parse Blue Document, create sessions per channel
  router.post('/start', async (req, res, next) => {
    try {
      const { documentYaml } = StartSessionSchema.parse(req.body);
      const result = await sessionService.startSessions(documentYaml);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/sessions/group/:groupId — all sessions for a document group
  router.get('/group/:groupId', async (req, res, next) => {
    try {
      const sessions = await sessionService.getSessionsByGroup(req.params.groupId);
      res.json(sessions);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/sessions/:id — session detail with processing history
  router.get('/:id', async (req, res, next) => {
    try {
      const session = await sessionService.getSessionWithHistory(req.params.id);
      if (!session) throw new AppError('Session not found', 404);
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/sessions/:id/process — manually trigger catch-up processing
  router.post('/:id/process', async (req, res, next) => {
    try {
      const session = await sessionService.getSession(req.params.id);
      if (!session) throw new AppError('Session not found', 404);
      await processingService.processSession(req.params.id);
      const updated = await sessionService.getSessionWithHistory(req.params.id);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
