import { LoginBody } from '@chat/shared';
import type { Request, RequestHandler } from 'express';
import { rateLimit, type Options } from 'express-rate-limit';
import type { Config } from '../config';
import { AppError } from '../lib/appError';
import { currentUser } from './requireAuth';

const LoginEmail = LoginBody.pick({ email: true });

function minuteLimit(config: Config, keyed: Partial<Options> = {}): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: config.authRateLimitPerMin,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests'));
    },
    ...keyed,
  });
}

function loginEmail(req: Request): string | null {
  const parsed = LoginEmail.safeParse(req.body);
  return parsed.success ? parsed.data.email : null;
}

export function authRateLimit(config: Config): RequestHandler {
  return minuteLimit(config);
}

// The client controls X-Forwarded-For through the Next.js proxy, so the per-IP limit is best effort;
// these keys cannot be forged.
export function loginAccountRateLimit(config: Config): RequestHandler {
  return minuteLimit(config, {
    skip: (req) => loginEmail(req) === null,
    keyGenerator: (req) => `login:${loginEmail(req) ?? ''}`,
  });
}

export function userRateLimit(config: Config): RequestHandler {
  return minuteLimit(config, { keyGenerator: (req) => `user:${currentUser(req).id}` });
}
