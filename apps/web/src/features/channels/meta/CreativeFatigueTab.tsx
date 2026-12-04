import type { Platform } from '@adpilot/shared';
import { Flame } from 'lucide-react';
import React, { useState } from 'react';
import { useGlobalFilters } from '@/core/workspace';
import { EmptyState, ErrorState, MoneyCell, StatusBadge } from '@/shared/patterns';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/shared/ui';
import { fmtPct } from '@/shared/utils/format';
import { useCreativeFatigue } from '../queries';

type FatigueSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export function CreativeFatigueTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [minSeverity, setMinSeverity] = useState<FatigueSeverity | 'ALL'>('ALL');

  const query = useCreativeFatigue(
    platform,
    filters,
    minSeverity === 'ALL' ? undefined : minSeverity,
  );
  const items = query.data?.data ?? [];
  const currency = query.data?.currency ?? 'USD';

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Flame className="h-4 w-4 text-amber-500" />
          <span>Detects rising frequency paired with decaying CTR over rolling windows</span>
        </div>

        <Select
          value={minSeverity}
          onValueChange={(v) => setMinSeverity(v as FatigueSeverity | 'ALL')}
        >
          <SelectTrigger className="h-8 w-[160px] text-xs">
            <SelectValue placeholder="All severities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All severities</SelectItem>
            <SelectItem value="INFO">Info+</SelectItem>
            <SelectItem value="WARNING">Warning+</SelectItem>
            <SelectItem value="CRITICAL">Critical only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {query.isLoading && items.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-32 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No creative fatigue detected"
          description="Frequency and CTR remain stable across your active creatives."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.adId}>
              <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CardTitle>{item.name}</CardTitle>
                    <StatusBadge status={item.severity} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.windowDays}-day fatigue window · Ad ID {item.adId.slice(0, 8)}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <div className="text-muted-foreground">Est. Waste</div>
                  <div className="text-sm font-semibold text-rose-500">
                    <MoneyCell micros={item.estimatedWasteMicros} currency={currency} />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-4 rounded-md border border-border bg-muted/20 p-3 text-xs tabular-nums">
                  <div>
                    <div className="text-muted-foreground">Frequency Shift</div>
                    <div className="mt-0.5 font-medium">
                      {item.frequency.start.toFixed(2)} →{' '}
                      <span className="text-amber-500">{item.frequency.end.toFixed(2)}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">CTR Decay</div>
                    <div className="mt-0.5 font-medium">
                      {fmtPct(item.ctr.start)} →{' '}
                      <span className="text-rose-500">{fmtPct(item.ctr.end)}</span>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-foreground">{item.recommendation}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
