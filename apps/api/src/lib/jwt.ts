import jwt from 'jsonwebtoken';
import { z } from 'zod';

const ALGORITHM = 'HS256';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const Subject = z.uuid();

export function signSession(userId: string, secret: string): string {
  return jwt.sign({}, secret, {
    algorithm: ALGORITHM,
    subject: userId,
    expiresIn: SESSION_TTL_SECONDS,
  });
}

export function verifySession(token: string, secret: string): string | null {
  try {
    const payload = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
    if (typeof payload === 'string') return null;
    const subject = Subject.safeParse(payload.sub);
    return subject.success ? subject.data : null;
  } catch {
    return null;
  }
}
