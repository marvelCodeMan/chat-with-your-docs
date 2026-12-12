'use client';

import type { DocumentItem } from '@chat/shared';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export type NameMatchDialogProps = {
  open: boolean;
  filename: string;
  matches: readonly DocumentItem[];
  busy: boolean;
  onReplace: (item: DocumentItem) => void;
  onUploadNew: () => Promise<void>;
  onClose: () => void;
};

function addedOn(createdAt: string): string {
  return new Date(createdAt).toLocaleDateString();
}

export function NameMatchDialog({
  open,
  filename,
  matches,
  busy,
  onReplace,
  onUploadNew,
  onClose,
}: NameMatchDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      title="A document with this name already exists"
      body={`Replace it with '${filename}' as a new version, or keep both.`}
      confirmLabel="Upload as a new document"
      variant="primary"
      onConfirm={onUploadNew}
      onClose={onClose}
    >
      <ul className="flex flex-col gap-2">
        {matches.map((item) => {
          const updating = item.latestVersion.status === 'processing';
          return (
            <li key={item.id}>
              <Button
                variant="secondary"
                className="w-full justify-start text-left"
                disabled={updating || busy}
                onClick={() => onReplace(item)}
              >
                {`Replace '${item.title}' (added ${addedOn(item.createdAt)})`}
                {updating ? ' · updating…' : ''}
              </Button>
            </li>
          );
        })}
      </ul>
    </ConfirmDialog>
  );
}
