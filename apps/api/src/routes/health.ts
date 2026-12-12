import { Router } from 'express';
import { checkHealth } from '../services/healthService';

export function healthRouter(): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const health = await checkHealth();
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  });
  return router;
}
