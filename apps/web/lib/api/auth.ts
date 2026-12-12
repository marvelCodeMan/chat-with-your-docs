import { AuthResponse, type User } from '@chat/shared';
import { z } from 'zod';
import { apiFetch } from './client';

const NoContent = z.undefined();

export async function getMe(): Promise<User> {
  return (await apiFetch('/api/auth/me', AuthResponse)).user;
}

export function logout(): Promise<undefined> {
  return apiFetch('/api/auth/logout', NoContent, { method: 'POST' });
}
