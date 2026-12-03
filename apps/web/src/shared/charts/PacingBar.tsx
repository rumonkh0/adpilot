import React from 'react';
import { StatusBadge } from '@/shared/patterns/StatusBadge';
import { fmtMoney, microsToChartNumber } from '@/shared/utils/format';

export function PacingBar({
  spentMicros,
  expectedMicros,
  monthBudgetMicros,
  status,
  currency,
}: {
  spentMicros: string;
  expectedMicros: string;
  monthBudgetMicros: string;
  status: 'UNDER' | 'ON_TRACK' | 'OVER';
  currency: string;
}): React.ReactElement {
  const budgetNum = Math.max(1, microsToChartNumber(monthBudgetMicros));
  const spentPct = Math.min(100, Math.max(0, (microsToChartNumber(spentMicros) / budgetNum) * 100));
  const expectedPct = Math.min(
    100,
    Math.max(0, (microsToChartNumber(expectedMicros) / budgetNum) * 100),
  );

  const barColor =
    status === 'OVER'
      ? 'bg-rose-500'
      : status === 'UNDER'
        ? 'bg-sky-500'
        : 'bg-emerald-500';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs text-muted-foreground">Spent vs. Monthly Cap</div>
          <div className="text-base font-semibold tabular-nums">
            {fmtMoney(spentMicros, currency)}{' '}
            <span className="text-xs font-normal text-muted-foreground">
              / {fmtMoney(monthBudgetMicros, currency)}
            </span>
          </div>
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${spentPct}%` }}
        />
        <div
          title={`Expected pacing: ${fmtMoney(expectedMicros, currency)}`}
          className="absolute inset-y-0 w-0.5 bg-foreground/80"
          style={{ left: `${expectedPct}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>Expected to date: {fmtMoney(expectedMicros, currency)}</span>
        <span>{spentPct.toFixed(1)}% of cap</span>
      </div>
    </div>
  );
}
