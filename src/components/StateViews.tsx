import { AlertCircle, CheckCircle2, Inbox, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

export function ToastBanner({
  message,
  variant = 'success',
  onDismiss,
}: {
  message: string;
  variant?: 'success' | 'error' | 'warning';
  onDismiss?: () => void;
}) {
  const styles =
    variant === 'error'
      ? 'bg-absent-container text-on-absent-container'
      : variant === 'warning'
        ? 'bg-late-container text-on-late-container'
        : 'bg-present-container text-on-present-container';

  return (
    <div
      role="status"
      className={`rounded-md px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md ${styles}`}
    >
      <div className="flex items-center gap-gutter-sm">
        {variant === 'error' || variant === 'warning' ? (
          <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        )}
        <span className="font-body text-body-md">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="font-label text-label-sm font-semibold hover:underline shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md animate-pulse">
      <div className="h-4 w-48 bg-light-surface-container rounded" />
      <div className="flex flex-col gap-gutter-sm">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-10 bg-light-surface-container-low rounded" />
        ))}
      </div>
    </div>
  );
}

export function EmptyStateCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-section flex flex-col items-center justify-center text-center gap-gutter-md">
      <div className="w-10 h-10 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface-variant">
        <Inbox className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="max-w-md flex flex-col gap-gutter-xs">
        <h2 className="font-headline text-headline-md font-semibold text-light-on-surface">
          {title}
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant">
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}

export function ErrorStateCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-md"
    >
      <div className="flex items-start gap-gutter-sm">
        <AlertCircle className="w-5 h-5 text-absent shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-label text-label-lg font-semibold text-light-on-surface">
            Unable to load data
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm font-semibold hover:bg-light-surface-container-low"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}
