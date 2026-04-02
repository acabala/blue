import { Router } from 'express';
import type { TimelineService } from '../../../application/timeline/TimelineService.js';
import { authMiddleware, getAuthUserId } from '../middleware/auth.middleware.js';
import { CreateTimelineSchema, UpdateTimelineSchema, CreateTimelineEntrySchema } from '@blue-challenge/shared';
import { AppError } from '../middleware/error-handler.js';
import { blue } from '../../blue/BlueContext.js';
import { serializeNode } from '../../blue/DocumentStateSerializer.js';

import type { SessionService } from '../../../application/session/SessionService.js';

export function createTimelineRoutes(timelineService: TimelineService, sessionService?: SessionService): Router {
  const router = Router();

  router.use(authMiddleware);

  router.get('/', async (req, res, next) => {
    try {
      const userId = getAuthUserId(req);
      const timelines = await timelineService.getUserTimelines(userId);
      res.json(timelines);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const userId = getAuthUserId(req);
      const data = CreateTimelineSchema.parse(req.body);
      const timeline = await timelineService.createTimeline(userId, data.name, data.description);
      res.status(201).json(timeline);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const timeline = await timelineService.getTimeline(req.params.id);
      if (!timeline) throw new AppError('Timeline not found', 404);
      res.json(timeline);
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const userId = getAuthUserId(req);
      const data = UpdateTimelineSchema.parse(req.body);
      const timeline = await timelineService.updateTimeline(req.params.id, userId, data);
      if (!timeline) throw new AppError('Timeline not found or not owned by you', 404);
      res.json(timeline);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const userId = getAuthUserId(req);
      const deleted = await timelineService.deleteTimeline(req.params.id, userId);
      if (!deleted) throw new AppError('Timeline not found or not owned by you', 404);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/entries', async (req, res, next) => {
    try {
      const afterSequence = req.query.after ? Number(req.query.after) : undefined;
      const entries = await timelineService.getEntries(req.params.id, afterSequence);
      res.json(entries);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/entries', async (req, res, next) => {
    try {
      const userId = getAuthUserId(req);
      const { entryYaml } = CreateTimelineEntrySchema.parse(req.body);
      // Parse YAML → BlueNode → serialize for storage
      // Using yamlToNode avoids jsonValueToNode type validation on user-provided data
      const entryNode = blue.yamlToNode(entryYaml);
      const entryData = serializeNode(entryNode);
      const entry = await timelineService.addEntry(req.params.id, userId, entryData);
      if (!entry) throw new AppError('Timeline not found or not owned by you', 403);
      res.status(201).json(entry);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/sessions', async (req, res, next) => {
    try {
      if (!sessionService) return res.json([]);
      const sessions = await sessionService.getSessionsByTimeline(req.params.id);
      res.json(sessions);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
