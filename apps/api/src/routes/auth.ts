import {
  DeleteAccountBody,
  LoginBody,
  SignupBody,
  type AuthResponse,
  type User,
} from '@chat/shared';
import { Router } from 'express';
import type { Config } from '../config';
import { clearSessionCookie, setSessionCookie } from '../lib/sessionCookie';
import { authRateLimit, loginAccountRateLimit, userRateLimit } from '../middleware/rateLimits';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import { deleteAccount, login, signup } from '../services/authService';

function toAuthResponse(user: User): AuthResponse {
  return { user: { id: user.id, email: user.email } };
}

export function authRouter(config: Config): Router {
  const router = Router();
  const limit = authRateLimit(config);
  const limitAccount = loginAccountRateLimit(config);
  const limitUser = userRateLimit(config);
  const authenticated = requireAuth(config);

  router.post('/signup', limit, async (req, res) => {
    const user = await signup(SignupBody.parse(req.body), config.bcryptCost);
    setSessionCookie(res, user.id, config);
    res.status(201).json(toAuthResponse(user));
  });

  router.post('/login', limit, limitAccount, async (req, res) => {
    const user = await login(LoginBody.parse(req.body), config.bcryptCost);
    setSessionCookie(res, user.id, config);
    res.status(200).json(toAuthResponse(user));
  });

  router.post('/logout', (_req, res) => {
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  router.get('/me', authenticated, (req, res) => {
    res.json(toAuthResponse(currentUser(req)));
  });

  router.delete('/account', authenticated, limitUser, async (req, res) => {
    const { password } = DeleteAccountBody.parse(req.body);
    await deleteAccount(currentUser(req).id, password);
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  return router;
}
