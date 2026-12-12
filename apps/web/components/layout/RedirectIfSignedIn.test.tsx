import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, json, ME, mockFetch } from '@/test/fetchMock';
import { nav, setLocation } from '@/test/navigationMock';
import { RedirectIfSignedIn } from './RedirectIfSignedIn';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);

beforeEach(() => {
  mockFetch({ 'GET /api/auth/me': () => json(200, { user: ME }) });
});

describe('public pages when already signed in', () => {
  it('replaces to the sanitised next path', async () => {
    setLocation('/login?next=/chat');
    render(<RedirectIfSignedIn />);
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/chat'));
  });

  it('ignores an off-site next', async () => {
    setLocation('/login?next=//evil.com');
    render(<RedirectIfSignedIn />);
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/documents'));
  });

  it('stays on the page when not signed in', async () => {
    setLocation('/login');
    const fetchMock = mockFetch({ 'GET /api/auth/me': () => apiError(401, 'UNAUTHENTICATED') });
    render(<RedirectIfSignedIn />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(nav.router.replace).not.toHaveBeenCalled();
  });
});
