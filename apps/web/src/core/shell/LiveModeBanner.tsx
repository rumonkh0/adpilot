import { ShieldAlert } from 'lucide-react';
import React from 'react';
import { useSystemHealth } from '@/core/api';

export function LiveModeBanner(): React.ReactElement | null {
  const { data } = useSystemHealth();

  if (data?.mode !== 'live') {
    return null;
  }

  return (
    <div className="flex items-center justify-center gap-2 bg-rose-600 px-3 py-1 text-xs font-medium text-white">
      <ShieldAlert className="h-3.5 w-3.5" />
      <span>LIVE MODE ACTIVE — Changes affect real ad accounts on Google &amp; Meta</span>
    </div>
  );
}
