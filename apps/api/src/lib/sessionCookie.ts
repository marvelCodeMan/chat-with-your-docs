import type { CookieOptions, Response } from 'express';
import type { Config } from '../config';
import { SESSION_TTL_SECONDS, signSession } from './jwt';

export const SESSION_COOKIE = 'session';

function baseOptions(config: Config): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    path: '/',
  };
}

export function setSessionCookie(res: Response, userId: string, config: Config): void {
  res.cookie(SESSION_COOKIE, signSession(userId, config.jwtSecret), {
    ...baseOptions(config),
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
}

export function clearSessionCookie(res: Response, config: Config): void {
  res.clearCookie(SESSION_COOKIE, baseOptions(config));
}
