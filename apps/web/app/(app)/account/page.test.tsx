import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppLayout from '@/app/(app)/layout';
import { fullPageLoad } from '@/lib/navigation/fullPageLoad';
import { apiError, json, ME, mockFetch } from '@/test/fetchMock';
import { setLocation } from '@/test/navigationMock';
import AccountPage from './page';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);
vi.mock('@/lib/navigation/fullPageLoad', () => ({ fullPageLoad: vi.fn() }));

function deleteCalls(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(([url]) => String(url) === '/api/auth/account');
}

function confirmButton() {
  return within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete account' });
}

async function openDeleteDialog() {
  render(
    <AppLayout>
      <AccountPage />
    </AppLayout>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
  return screen.getByRole('dialog');
}

beforeEach(() => {
  setLocation('/account');
  vi.mocked(fullPageLoad).mockReset();
});

describe('account page', () => {
  it("shows the user's email", async () => {
    mockFetch({ 'GET /api/auth/me': () => json(200, { user: ME }) });
    render(
      <AppLayout>
        <AccountPage />
      </AppLayout>,
    );
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getAllByText('a@x.com').length).toBeGreaterThan(0);
  });

  it('keeps confirm disabled until a password is typed; Cancel sends nothing', async () => {
    const fetchMock = mockFetch({ 'GET /api/auth/me': () => json(200, { user: ME }) });
    const dialog = await openDeleteDialog();
    const confirm = within(dialog).getByRole('button', { name: 'Delete account' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Password'), 'x');
    expect(confirm).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deleteCalls(fetchMock)).toHaveLength(0);
  });

  it('sends DELETE with the password and leaves with a full page load', async () => {
    const fetchMock = mockFetch({
      'GET /api/auth/me': () => json(200, { user: ME }),
      'DELETE /api/auth/account': () => new Response(null, { status: 204 }),
    });
    await openDeleteDialog();
    await userEvent.type(screen.getByLabelText('Password'), 'password-123');
    await userEvent.click(confirmButton());
    await waitFor(() =>
      expect(fullPageLoad).toHaveBeenCalledWith('/signup?notice=account-deleted'),
    );
    const [[, init] = []] = deleteCalls(fetchMock);
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(String(init?.body))).toEqual({ password: 'password-123' });
  });

  it('shows "Incorrect password." and stays when the password is wrong', async () => {
    mockFetch({
      'GET /api/auth/me': () => json(200, { user: ME }),
      'DELETE /api/auth/account': () => apiError(401, 'INVALID_CREDENTIALS'),
    });
    await openDeleteDialog();
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password');
    await userEvent.click(confirmButton());
    expect(await screen.findByText('Incorrect password.')).toBeInTheDocument();
    expect(fullPageLoad).not.toHaveBeenCalled();
  });
});
