import { RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import React from 'react';
import { useSystemHealth } from '@/core/api';

export function LiveModeBanner(): React.ReactElement | null {
  const { data, isError, isFetching, refetch } = useSystemHealth();

  return (
    <>
      {isError && (
        <div className="flex flex-wrap items-center justify-center gap-2 bg-amber-600 px-3 py-1.5 text-xs font-medium text-white">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Backend API unreachable — Start the NestJS API server on port 4000 to load live analytics &amp; settings.
          </span>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/25 disabled:opacity-60"
          >
            <RefreshCw className="h-3 w-3" />
            {isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}
      {data?.mode === 'live' && (
        <div className="flex items-center justify-center gap-2 bg-rose-600 px-3 py-1 text-xs font-medium text-white">
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>LIVE MODE ACTIVE — Changes affect real ad accounts on Google &amp; Meta</span>
        </div>
      )}
    </>
  );
}
