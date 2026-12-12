import type { AuthUser } from '../middleware/requireAuth';

declare global {
  namespace Express {
    interface Locals {
      requestId: string;
    }
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
