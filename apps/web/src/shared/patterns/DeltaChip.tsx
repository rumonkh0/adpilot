import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import React from 'react';
import { cn } from '@/shared/utils/cn';
import { fmtDelta } from '@/shared/utils/format';
import { METRIC_META, type MetricKey, type MetricPolarity } from '@/shared/utils/metrics';

export function DeltaChip({
  deltaPct,
  metric,
  polarity,
}: {
  deltaPct: number | null | undefined;
  metric?: MetricKey;
  polarity?: MetricPolarity;
}): React.ReactElement {
  if (deltaPct === null || deltaPct === undefined || Number.isNaN(deltaPct)) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-muted-foreground">
        <Minus className="h-3 w-3" />
        <span>—</span>
      </span>
    );
  }

  const effectivePolarity = polarity ?? (metric ? METRIC_META[metric].polarity : 'neutral');
  const isPositive = deltaPct > 0;
  const isZero = Math.abs(deltaPct) < 0.05;

  let toneClass = 'text-muted-foreground bg-muted/60';
  if (!isZero && effectivePolarity !== 'neutral') {
    const isGood =
      (effectivePolarity === 'higher_is_better' && isPositive) ||
      (effectivePolarity === 'lower_is_better' && !isPositive);
    toneClass = isGood
      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
      : 'text-rose-600 dark:text-rose-400 bg-rose-500/10';
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums',
        toneClass,
      )}
    >
      {isZero ? (
        <Minus className="h-3 w-3" />
      ) : isPositive ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : (
        <ArrowDownRight className="h-3 w-3" />
      )}
      {fmtDelta(deltaPct)}
    </span>
  );
}
