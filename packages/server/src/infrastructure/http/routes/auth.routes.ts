import { Router } from 'express';
import { SignupSchema, SigninSchema } from '@blue-challenge/shared';
import { AppError } from '../middleware/error-handler.js';
import type { AuthService } from '../../../application/auth/AuthService.js';

export function createAuthRoutes(authService: AuthService): Router {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const { email, password } = SignupSchema.parse(req.body);
      const result = await authService.signup(email, password);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/signin', async (req, res, next) => {
    try {
      const { email, password } = SigninSchema.parse(req.body);
      const result = await authService.signin(email, password);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
