import type { User } from '@chat/shared';
import type { Request, RequestHandler } from 'express';
import type { Config } from '../config';
import { AppError } from '../lib/appError';
import { clearSessionCookie, SESSION_COOKIE } from '../lib/sessionCookie';
import { userForSession } from '../services/authService';

export type AuthUser = User;

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Not signed in');

export function requireAuth(config: Config): RequestHandler {
  return async (req, res, next) => {
    const user = await userForSession(req.cookies?.[SESSION_COOKIE], config.jwtSecret);
    if (!user) {
      clearSessionCookie(res, config);
      next(unauthenticated());
      return;
    }
    req.user = user;
    next();
  };
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthenticated();
  return req.user;
}
