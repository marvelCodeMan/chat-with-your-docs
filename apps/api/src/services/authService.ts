import type { LoginBody, SignupBody, User } from '@chat/shared';
import { AppError } from '../lib/appError';
import { verifySession } from '../lib/jwt';
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../lib/password';
import * as usersRepo from '../repositories/usersRepo';

const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

export async function signup(input: SignupBody, bcryptCost: number): Promise<User> {
  const user = await usersRepo.insert(input.email, await hashPassword(input.password, bcryptCost));
  if (!user) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  return user;
}

export async function login(input: LoginBody, bcryptCost: number): Promise<User> {
  const found = await usersRepo.findByEmail(input.email);
  if (!found) {
    await verifyAgainstDummy(input.password, bcryptCost);
    throw invalidCredentials();
  }
  if (!(await verifyPassword(input.password, found.passwordHash))) throw invalidCredentials();
  return { id: found.id, email: found.email };
}

export async function userForSession(token: unknown, jwtSecret: string): Promise<User | null> {
  const userId = typeof token === 'string' ? verifySession(token, jwtSecret) : null;
  return userId ? usersRepo.findById(userId) : null;
}

export async function deleteAccount(userId: string, password: string): Promise<void> {
  const hash = await usersRepo.findPasswordHash(userId);
  if (!hash || !(await verifyPassword(password, hash))) throw invalidCredentials();
  if (!(await usersRepo.deleteById(userId))) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Not signed in');
  }
}
