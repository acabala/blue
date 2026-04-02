import type { Request, Response, NextFunction } from 'express';
import { jwtVerify } from 'jose';

export interface AuthenticatedRequest extends Request {
  userId: string;
}

export function getAuthUserId(req: Request): string {
  return (req as AuthenticatedRequest).userId;
}

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-secret-changeme',
);

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  const xUserId = req.headers['x-user-id'] as string | undefined;

  if (authHeader?.startsWith('Bearer ')) {
    try {
      const token = authHeader.slice(7);
      const { payload } = await jwtVerify(token, JWT_SECRET);
      (req as AuthenticatedRequest).userId = payload.sub as string;
      next();
      return;
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }
  }

  // Backward compat for integration tests and dev tools (X-User-Id header)
  if (xUserId) {
    (req as AuthenticatedRequest).userId = xUserId;
    next();
    return;
  }

  res.status(401).json({ error: 'Authentication required' });
}
