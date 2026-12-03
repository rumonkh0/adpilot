import { HelpCircle } from 'lucide-react';
import React from 'react';
import { Card, Skeleton, Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import { METRIC_META, type MetricKey } from '@/shared/utils/metrics';
import { DeltaChip } from './DeltaChip';
import { Sparkline, type SparklinePoint } from './Sparkline';

export function KpiCard({
  label,
  value,
  subValue,
  metric,
  deltaPct,
  sparkline,
  sparklineColor,
  loading = false,
  className,
}: {
  label?: string;
  value: React.ReactNode;
  subValue?: string;
  metric?: MetricKey;
  deltaPct?: number | null;
  sparkline?: SparklinePoint[];
  sparklineColor?: string;
  loading?: boolean;
  className?: string;
}): React.ReactElement {
  const meta = metric ? METRIC_META[metric] : undefined;
  const displayLabel = label ?? meta?.label ?? '';

  if (loading) {
    return (
      <Card className={cn('p-4', className)}>
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="mt-3 h-7 w-32" />
        <Skeleton className="mt-3 h-4 w-16" />
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        'flex flex-col justify-between p-4 transition-colors duration-150 hover:border-border/90',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{displayLabel}</span>
        {meta && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`About ${displayLabel}`}
                className="text-muted-foreground/70 hover:text-foreground"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{meta.description}</TooltipContent>
          </Tooltip>
        )}
      </div>

      <div className="mt-2.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            {value}
          </div>
          {subValue && (
            <div className="mt-0.5 truncate text-[11px] tabular-nums text-muted-foreground">
              {subValue}
            </div>
          )}
        </div>
        {sparkline && sparkline.length > 0 && (
          <Sparkline data={sparkline} color={sparklineColor} />
        )}
      </div>

      {deltaPct !== undefined && (
        <div className="mt-2.5 flex items-center gap-1.5">
          <DeltaChip deltaPct={deltaPct} metric={metric} />
          <span className="text-[11px] text-muted-foreground">vs previous</span>
        </div>
      )}
    </Card>
  );
}

export function KpiGrid({
  children,
  columns = 4,
  className,
}: {
  children: React.ReactNode;
  columns?: 3 | 4 | 5;
  className?: string;
}): React.ReactElement {
  const colClass =
    columns === 3
      ? 'md:grid-cols-3'
      : columns === 5
        ? 'md:grid-cols-3 xl:grid-cols-5'
        : 'sm:grid-cols-2 lg:grid-cols-4';
  return <div className={cn('grid grid-cols-1 gap-4', colClass, className)}>{children}</div>;
}
