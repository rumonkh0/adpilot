import type { GuardrailCheckItem } from '@adpilot/shared';
import { CheckCircle2, XCircle } from 'lucide-react';
import React from 'react';
import { cn } from '@/shared/utils/cn';
import { fmtMoney } from '@/shared/utils/format';

export function GuardrailChecklist({
  checks,
  currency = 'USD',
  className,
}: {
  checks: GuardrailCheckItem[];
  currency?: string;
  className?: string;
}): React.ReactElement | null {
  if (checks.length === 0) {
    return null;
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Guardrail Checks
      </div>
      <div className="divide-y divide-border rounded-md border border-border bg-card">
        {checks.map((check, idx) => (
          <div
            key={`${check.rule}-${idx}`}
            className="flex items-start gap-2.5 px-3 py-2 text-xs"
          >
            {check.passed ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            ) : (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-foreground">
                  {check.rule}
                </span>
                {check.limitMicros && check.actualMicros && (
                  <span className="tabular-nums text-[11px] text-muted-foreground">
                    {fmtMoney(check.actualMicros, currency)} / limit{' '}
                    {fmtMoney(check.limitMicros, currency)}
                  </span>
                )}
                {check.limitPct !== undefined && check.actualPct !== undefined && (
                  <span className="tabular-nums text-[11px] text-muted-foreground">
                    {check.actualPct >= 0 ? '+' : ''}
                    {check.actualPct}% / max ±{check.limitPct}%
                  </span>
                )}
              </div>
              {check.message && <p className="text-rose-500">{check.message}</p>}
              {check.note && <p className="text-muted-foreground">{check.note}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
