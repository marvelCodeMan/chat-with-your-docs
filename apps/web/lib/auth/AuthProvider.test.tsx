import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import AppLayout from '@/app/(app)/layout';
import { apiFetch } from '@/lib/api/client';
import { fullPageLoad } from '@/lib/navigation/fullPageLoad';
import { apiError, json, ME, mockFetch, never } from '@/test/fetchMock';
import { nav, setLocation } from '@/test/navigationMock';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);
vi.mock('@/lib/navigation/fullPageLoad', () => ({ fullPageLoad: vi.fn() }));

function Protected() {
  return <p>protected content</p>;
}

function renderApp(child = <Protected />) {
  return render(<AppLayout>{child}</AppLayout>);
}

beforeEach(() => {
  setLocation('/documents');
  vi.mocked(fullPageLoad).mockReset();
});

describe('route guard (W5)', () => {
  it('shows a spinner and does not mount children while me is pending', () => {
    mockFetch({ 'GET /api/auth/me': never });
    renderApp();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('protected content')).not.toBeInTheDocument();
  });

  it('replaces to /login with next on 401 and never renders the child', async () => {
    setLocation('/chat');
    mockFetch({ 'GET /api/auth/me': () => apiError(401, 'UNAUTHENTICATED') });
    renderApp();
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/login?next=%2Fchat'));
    expect(screen.queryByText('protected content')).not.toBeInTheDocument();
    expect(fullPageLoad).not.toHaveBeenCalled();
  });

  it('renders the header and child when me succeeds', async () => {
    mockFetch({ 'GET /api/auth/me': () => json(200, { user: ME }) });
    renderApp();
    expect(await screen.findByText('protected content')).toBeInTheDocument();
    expect(screen.getByText('a@x.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Documents' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current');
  });

  it('shows a retryable error, not a redirect, when me fails on the network', async () => {
    const fetchMock = mockFetch({});
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    fetchMock.mockResolvedValueOnce(json(200, { user: ME }));
    renderApp();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Can't reach the server");
    expect(nav.router.replace).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('protected content')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sends a protected page to /login with a full page load when its API call gets 401', async () => {
    function CallsApi() {
      useEffect(() => {
        apiFetch('/api/documents', z.unknown()).catch(() => undefined);
      }, []);
      return <p>page</p>;
    }
    mockFetch({
      'GET /api/auth/me': () => json(200, { user: ME }),
      'GET /api/documents': () => apiError(401, 'UNAUTHENTICATED'),
    });
    renderApp(<CallsApi />);
    await waitFor(() => expect(fullPageLoad).toHaveBeenCalledWith('/login?next=%2Fdocuments'));
  });
});

describe('header', () => {
  it('logs out with a POST and a full page load to /login', async () => {
    const fetchMock = mockFetch({
      'GET /api/auth/me': () => json(200, { user: ME }),
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    });
    renderApp();
    await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(fullPageLoad).toHaveBeenCalledWith('/login'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('stays put with an inline error when logout fails (W18)', async () => {
    mockFetch({
      'GET /api/auth/me': () => json(200, { user: ME }),
      'POST /api/auth/logout': () => apiError(500, 'INTERNAL'),
    });
    renderApp();
    await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(fullPageLoad).not.toHaveBeenCalled();
  });

  it('renders API text as text, never as HTML (W3)', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    mockFetch({ 'GET /api/auth/me': () => json(200, { user: { ...ME, email: hostile } }) });
    const { container } = renderApp();
    expect(await screen.findByText(hostile)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});
