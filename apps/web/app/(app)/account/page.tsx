'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { TextField } from '@/components/ui/TextField';
import { deleteAccount } from '@/lib/api/auth';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAction } from '@/lib/hooks/useAction';
import { fullPageLoad } from '@/lib/navigation/fullPageLoad';

export default function AccountPage() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const removal = useAction(deleteAccount);

  function close() {
    setOpen(false);
    setPassword('');
    removal.clearError();
  }

  async function confirm() {
    const result = await removal.run({ password });
    if (result.ok) fullPageLoad('/signup?notice=account-deleted');
  }

  return (
    <section className="flex max-w-xl flex-col gap-6">
      <h1 className="text-xl font-semibold">Account</h1>
      <dl className="text-sm">
        <dt className="text-neutral-500">Email</dt>
        <dd className="font-medium">{user.email}</dd>
      </dl>
      <div className="flex flex-col gap-2 rounded-lg border border-red-200 p-4">
        <h2 className="font-semibold">Delete account</h2>
        <p className="text-sm text-neutral-600">
          Permanently deletes your account, every document, and all your chat history.
        </p>
        <div>
          <Button variant="danger" onClick={() => setOpen(true)}>
            Delete account
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={open}
        title="Delete your account?"
        body="This permanently deletes your account, all your documents and all your chat history. It can't be undone."
        confirmLabel="Delete account"
        confirmDisabled={password.length === 0}
        onConfirm={confirm}
        onClose={close}
      >
        <div className="flex flex-col gap-3">
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {removal.error ? (
            <ErrorBanner
              code={removal.error.code}
              {...(removal.error.code === 'INVALID_CREDENTIALS'
                ? { message: 'Incorrect password.' }
                : {})}
            />
          ) : null}
        </div>
      </ConfirmDialog>
    </section>
  );
}
