import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, json, ME, mockFetch, never } from '@/test/fetchMock';
import { nav, setLocation } from '@/test/navigationMock';
import { AuthForm } from './AuthForm';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);

async function fillAndSubmit(email: string, password: string, submit: string) {
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: submit }));
}

beforeEach(() => {
  setLocation('/login');
});

describe('login form', () => {
  it('shows a validation message for a bad email and makes no request', async () => {
    const fetchMock = mockFetch({});
    render(<AuthForm mode="login" />);
    await fillAndSubmit('bad-email', 'password-123', 'Log in');
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows "Invalid email or password" on 401 INVALID_CREDENTIALS', async () => {
    mockFetch({ 'POST /api/auth/login': () => apiError(401, 'INVALID_CREDENTIALS') });
    render(<AuthForm mode="login" />);
    await fillAndSubmit('a@x.com', 'password-123', 'Log in');
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(nav.router.replace).not.toHaveBeenCalled();
  });

  it('navigates to /documents after a successful login', async () => {
    const fetchMock = mockFetch({ 'POST /api/auth/login': () => json(200, { user: ME }) });
    render(<AuthForm mode="login" />);
    await fillAndSubmit(' A@X.com ', 'password-123', 'Log in');
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/documents'));
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'a@x.com', password: 'password-123' });
  });

  it('returns to a safe next path after login', async () => {
    setLocation('/login?next=%2Fchat');
    mockFetch({ 'POST /api/auth/login': () => json(200, { user: ME }) });
    render(<AuthForm mode="login" />);
    await fillAndSubmit('a@x.com', 'password-123', 'Log in');
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/chat'));
  });

  it('disables submit while the request is pending', async () => {
    mockFetch({ 'POST /api/auth/login': never });
    render(<AuthForm mode="login" />);
    await fillAndSubmit('a@x.com', 'password-123', 'Log in');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled();
  });

  it('uses the auth wording for RATE_LIMITED', async () => {
    mockFetch({ 'POST /api/auth/login': () => apiError(429, 'RATE_LIMITED') });
    render(<AuthForm mode="login" />);
    await fillAndSubmit('a@x.com', 'password-123', 'Log in');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts, try again in a minute',
    );
  });
});

describe('signup form', () => {
  it('shows the "already exists" message on 409', async () => {
    setLocation('/signup');
    mockFetch({ 'POST /api/auth/signup': () => apiError(409, 'EMAIL_TAKEN') });
    render(<AuthForm mode="signup" />);
    await fillAndSubmit('a@x.com', 'password-123', 'Sign up');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists',
    );
  });

  it('rejects a 7-character password before sending anything', async () => {
    setLocation('/signup');
    const fetchMock = mockFetch({});
    render(<AuthForm mode="signup" />);
    await fillAndSubmit('a@x.com', 'short12', 'Sign up');
    expect(screen.getByText('Password must be 8 to 72 characters.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
