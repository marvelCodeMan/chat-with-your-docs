import { messageFor } from '@/lib/api/messages';
import type { AppErrorCode } from '@/lib/api/errors';
import { Button } from './Button';

export type ErrorBannerProps = {
  code: AppErrorCode;
  message?: string;
  onRetry?: () => void;
};

export function ErrorBanner({ code, message, onRetry }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <span>{message ?? messageFor(code)}</span>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
