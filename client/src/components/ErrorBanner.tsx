// client/src/components/ErrorBanner.tsx
interface Props {
  message: string;
  onRetry?: () => void;
}

export function ErrorBanner({ message, onRetry }: Props) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/70 p-4" data-testid="error-banner" role="alert">
      <div className="flex items-start gap-3">
        <span className="text-red-500 text-lg shrink-0" aria-hidden="true">!</span>
        <div className="flex-1">
          <p className="text-sm text-red-800 font-medium">Error</p>
          <p className="text-sm text-red-700 mt-0.5">{message}</p>
        </div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="shrink-0 text-xs bg-white border border-red-300 text-red-600 rounded px-2 py-1 hover:bg-red-50"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
