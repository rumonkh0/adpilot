import React, { useEffect } from 'react';
import { FilterBar } from './FilterBar';

export function PageShell({
  title,
  description,
  actions,
  showFilters = true,
  hidePlatformFilter = false,
  hideAccountFilter = false,
  hideCompareFilter = false,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  showFilters?: boolean;
  hidePlatformFilter?: boolean;
  hideAccountFilter?: boolean;
  hideCompareFilter?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  useEffect(() => {
    document.title = `${title} · AdPilot`;
  }, [title]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
      </div>

      {showFilters && (
        <FilterBar
          hidePlatform={hidePlatformFilter}
          hideAccount={hideAccountFilter}
          hideCompare={hideCompareFilter}
        />
      )}

      <div className="space-y-6">{children}</div>
    </div>
  );
}
