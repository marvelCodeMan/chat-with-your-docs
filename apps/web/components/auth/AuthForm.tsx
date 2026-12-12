'use client';

import { LoginBody, SignupBody, type User } from '@chat/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { TextField } from '@/components/ui/TextField';
import { login, signup } from '@/lib/api/auth';
import type { AppErrorCode } from '@/lib/api/errors';
import { safeNext } from '@/lib/auth/safeNext';
import { useAction } from '@/lib/hooks/useAction';

type Mode = 'login' | 'signup';
type Credentials = { email: string; password: string };
type FieldErrors = Partial<Record<keyof Credentials, string>>;

const MODES: Record<
  Mode,
  {
    title: string;
    submit: string;
    schema: z.ZodType<Credentials>;
    call: (body: Credentials) => Promise<User>;
    passwordAutoComplete: string;
    switchPrompt: string;
    switchLabel: string;
    switchHref: string;
  }
> = {
  login: {
    title: 'Log in',
    submit: 'Log in',
    schema: LoginBody,
    call: login,
    passwordAutoComplete: 'current-password',
    switchPrompt: "Don't have an account?",
    switchLabel: 'Sign up',
    switchHref: '/signup',
  },
  signup: {
    title: 'Create an account',
    submit: 'Sign up',
    schema: SignupBody,
    call: signup,
    passwordAutoComplete: 'new-password',
    switchPrompt: 'Already have an account?',
    switchLabel: 'Log in',
    switchHref: '/login',
  },
};

const FIELD_MESSAGES: Record<keyof Credentials, string> = {
  email: 'Enter a valid email address.',
  password: 'Password must be 8 to 72 characters.',
};

const FORM_OVERRIDES: Partial<Record<AppErrorCode, string>> = {
  RATE_LIMITED: 'Too many attempts, try again in a minute',
};

function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === 'email' || field === 'password') errors[field] = FIELD_MESSAGES[field];
  }
  return errors;
}

export function AuthForm({ mode }: { mode: Mode }) {
  const copy = MODES[mode];
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const action = useAction(copy.call);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = copy.schema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(fieldErrorsFrom(parsed.error));
      return;
    }
    setFieldErrors({});
    const result = await action.run(parsed.data);
    if (result.ok) router.replace(safeNext(next));
  }

  const switchHref = next ? `${copy.switchHref}?next=${encodeURIComponent(next)}` : copy.switchHref;

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{copy.title}</h1>
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={fieldErrors.email ?? null}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete={copy.passwordAutoComplete}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={fieldErrors.password ?? null}
      />
      {action.error ? (
        <ErrorBanner
          code={action.error.code}
          {...(FORM_OVERRIDES[action.error.code]
            ? { message: FORM_OVERRIDES[action.error.code] }
            : {})}
        />
      ) : null}
      <Button type="submit" loading={action.pending}>
        {copy.submit}
      </Button>
      <p className="text-center text-sm text-neutral-600">
        {copy.switchPrompt}{' '}
        <Link href={switchHref} className="text-indigo-700 underline">
          {copy.switchLabel}
        </Link>
      </p>
    </form>
  );
}
