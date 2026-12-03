import type { Platform } from '@adpilot/shared';
import React from 'react';
import { getPlatformConfig } from '@/core/config/platforms';
import { cn } from '@/shared/utils/cn';

export function PlatformBadge({
  platform,
  className,
}: {
  platform: Platform;
  className?: string;
}): React.ReactElement {
  const config = getPlatformConfig(platform);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium',
        config.badgeClassName,
        className,
      )}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: config.color }}
        aria-hidden="true"
      />
      {config.shortLabel}
    </span>
  );
}
