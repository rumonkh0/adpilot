import { AlertTriangle, Check, Copy, Info, Plug, RefreshCw } from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { isApiError } from '@/core/api';
import { Button } from '@/shared/ui';

export function ErrorState({
  error,
  onRetry,
  title,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const apiErr = isApiError(error) ? error : null;

  if (apiErr?.code === 'NOT_SUPPORTED') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-sky-500/30 bg-sky-500/5 p-4">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">
            {title ?? 'Report not supported on this platform'}
          </p>
          <p className="text-xs text-muted-foreground">{apiErr.message}</p>
        </div>
      </div>
    );
  }

  if (apiErr?.code === 'CURRENCY_MISMATCH') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">Mixed account currencies</p>
          <p className="text-xs text-muted-foreground">
            {apiErr.message} Select a single ad account in the filter bar above to view aggregated
            monetary metrics.
          </p>
        </div>
      </div>
    );
  }

  if (apiErr?.code === 'CONNECTION_UNAVAILABLE') {
    return (
      <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <Plug className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">Ad platform connection unavailable</p>
            <p className="text-xs text-muted-foreground">{apiErr.message}</p>
          </div>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link to="/ops/connections">Check Connections</Link>
        </Button>
      </div>
    );
  }

  const message =
    apiErr?.message ??
    (error instanceof Error ? error.message : 'Unexpected error while loading data.');
  const code = apiErr?.code ?? 'UNKNOWN_ERROR';
  const requestId = apiErr?.requestId;

  const copyRequestId = async () => {
    if (!requestId || typeof navigator === 'undefined') {
      return;
    }
    await navigator.clipboard.writeText(requestId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col justify-between gap-4 rounded-lg border border-rose-500/30 bg-rose-500/5 p-5 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-foreground">
              {title ?? 'Failed to load data'}
            </p>
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-rose-500">
              {code}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{message}</p>
          {requestId && (
            <button
              type="button"
              onClick={() => void copyRequestId()}
              className="inline-flex items-center gap-1.5 pt-1 font-mono text-[11px] text-muted-foreground hover:text-foreground"
            >
              <span>requestId: {requestId}</span>
              {copied ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      </div>

      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry} className="shrink-0">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}
