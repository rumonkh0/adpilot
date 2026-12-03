import React from 'react';
import { Skeleton } from '@/shared/ui';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { SectionCard } from './SectionCard';

export function ChartCard({
  title,
  description,
  actions,
  isLoading,
  isError,
  error,
  onRetry,
  isEmpty,
  emptyTitle = 'No data in selected period',
  emptyDescription = 'Try widening the date range or clearing platform/account filters.',
  heightClassName = 'h-[300px]',
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  onRetry?: () => void;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  heightClassName?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <SectionCard title={title} description={description} actions={actions}>
      {isLoading ? (
        <div className={heightClassName}>
          <Skeleton className="h-full w-full" />
        </div>
      ) : isError ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : isEmpty ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className={heightClassName}>{children}</div>
      )}
    </SectionCard>
  );
}
