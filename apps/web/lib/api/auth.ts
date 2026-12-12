import {
  AuthResponse,
  type DeleteAccountBody,
  type LoginBody,
  type SignupBody,
  type User,
} from '@chat/shared';
import { z } from 'zod';
import { apiFetch } from './client';

const NoContent = z.undefined();

export async function getMe(): Promise<User> {
  return (await apiFetch('/api/auth/me', AuthResponse)).user;
}

export async function login(body: LoginBody): Promise<User> {
  return (await apiFetch('/api/auth/login', AuthResponse, { method: 'POST', body })).user;
}

export async function signup(body: SignupBody): Promise<User> {
  return (await apiFetch('/api/auth/signup', AuthResponse, { method: 'POST', body })).user;
}

export function logout(): Promise<undefined> {
  return apiFetch('/api/auth/logout', NoContent, { method: 'POST' });
}

export function deleteAccount(body: DeleteAccountBody): Promise<undefined> {
  return apiFetch('/api/auth/account', NoContent, { method: 'DELETE', body });
}
