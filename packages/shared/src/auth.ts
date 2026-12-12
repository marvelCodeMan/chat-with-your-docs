import { z } from 'zod';

const PASSWORD_MIN_BYTES = 8;
const PASSWORD_MAX_BYTES = 72;

const utf8Bytes = (value: string): number => new TextEncoder().encode(value).length;

export const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));

// bcrypt ignores bytes past 72, so longer passwords are rejected rather than silently truncated.
export const Password = z.string().refine(
  (value) => {
    const bytes = utf8Bytes(value);
    return bytes >= PASSWORD_MIN_BYTES && bytes <= PASSWORD_MAX_BYTES;
  },
  { message: `Password must be ${PASSWORD_MIN_BYTES}–${PASSWORD_MAX_BYTES} bytes` },
);

export const SignupBody = z.object({ email: Email, password: Password });
export type SignupBody = z.infer<typeof SignupBody>;

export const LoginBody = z.object({ email: Email, password: Password });
export type LoginBody = z.infer<typeof LoginBody>;

export const DeleteAccountBody = z.object({ password: z.string().min(1) });
export type DeleteAccountBody = z.infer<typeof DeleteAccountBody>;

export const User = z.object({ id: z.uuid(), email: z.string() });
export type User = z.infer<typeof User>;

export const AuthResponse = z.object({ user: User });
export type AuthResponse = z.infer<typeof AuthResponse>;
