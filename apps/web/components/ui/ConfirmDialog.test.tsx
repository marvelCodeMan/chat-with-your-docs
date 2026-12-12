import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

function Harness({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete thing
      </button>
      <ConfirmDialog
        open={open}
        title="Delete it?"
        confirmLabel="Delete"
        onConfirm={async () => {
          await onConfirm();
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

async function openDialog(onConfirm: () => Promise<void>) {
  render(<Harness onConfirm={onConfirm} />);
  const trigger = screen.getByRole('button', { name: 'Delete thing' });
  await userEvent.click(trigger);
  return trigger;
}

describe('ConfirmDialog', () => {
  it('Cancel closes without confirming and returns focus to the trigger', async () => {
    const onConfirm = vi.fn(async () => undefined);
    const trigger = await openDialog(onConfirm);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('Esc (the dialog cancel event) closes without confirming', async () => {
    const onConfirm = vi.fn(async () => undefined);
    await openDialog(onConfirm);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirms once even when clicked twice while pending, then returns focus', async () => {
    let finish: () => void = () => undefined;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const trigger = await openDialog(onConfirm);
    const confirm = screen.getByRole('button', { name: 'Delete' });
    await userEvent.click(confirm);
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('labels each dialog by its own title when several are on one page', () => {
    const noop = () => Promise.resolve();
    render(
      <>
        <ConfirmDialog open title="First" confirmLabel="A" onConfirm={noop} onClose={() => {}} />
        <ConfirmDialog open title="Second" confirmLabel="B" onConfirm={noop} onClose={() => {}} />
      </>,
    );
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument();
  });
});
