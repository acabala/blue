import type { Request, Response, NextFunction } from 'express';

export interface AuthenticatedRequest extends Request {
  userId: string;
}

export function getAuthUserId(req: Request): string {
  return (req as AuthenticatedRequest).userId;
}

// Stub: reads X-User-Id header, falls back to a fixed dev user ID.
// Replace with real auth when needed.
const DEV_USER_ID = '00000000-0000-0000-0000-000000000001';

export function authMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  (req as AuthenticatedRequest).userId =
    (req.headers['x-user-id'] as string) || DEV_USER_ID;
  next();
}
