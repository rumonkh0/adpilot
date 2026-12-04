import type { Platform } from '@adpilot/shared';
import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PacingBar } from '@/shared/charts';
import { ChartCard, ErrorState, KpiCard, KpiGrid, SectionCard } from '@/shared/patterns';
import { Badge, Input } from '@/shared/ui';
import { fmtMoneyCompact, fmtPctDirect, fmtRoas, microsToChartNumber } from '@/shared/utils/format';
import { useBudgetForecast } from '../queries';

export function BudgetForecastCard({
  platform,
  accountId,
}: {
  platform?: Platform;
  accountId?: string;
}): React.ReactElement {
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const query = useBudgetForecast({
    yearMonth: selectedMonth || undefined,
    platform,
    accountId,
  });

  const data = query.data;

  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        onRetry={() => void query.refetch()}
        title="Unable to load budget forecast"
      />
    );
  }

  const maChartData =
    data?.movingAverages.map((m) => ({
      window: `${m.windowDays}d Avg`,
      dailySpend: microsToChartNumber(m.avgDailySpendMicros),
      dailyRevenue: microsToChartNumber(m.avgDailyRevenueMicros),
      trueRoas: Number(m.avgTrueRoas.toFixed(2)),
    })) ?? [];

  return (
    <div className="space-y-6">
      <SectionCard
        title="Monthly Budget Pacing, Billing VAT & Run-Rate Forecast"
        description={
          data
            ? `Month ${data.yearMonth}: ${data.elapsedDays}/${data.daysInMonth} days elapsed (${data.remainingDays} remaining)`
            : 'Configured monthly cap or active campaign daily budgets with trailing 7-day forecast'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <Badge variant={data.vatTaxPct > 0 ? 'info' : 'outline'} className="text-[11px]">
                Billing VAT: {fmtPctDirect(data.vatTaxPct, 1)}
              </Badge>
            )}
            <Input
              type="month"
              aria-label="Forecast month"
              value={selectedMonth || (data?.yearMonth ?? '')}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-8 w-[145px] text-xs"
            />
          </div>
        }
      >
        {data && (
          <div className="space-y-5">
            <PacingBar
              spentMicros={data.spentToDateMicros}
              expectedMicros={data.expectedToDateMicros}
              monthBudgetMicros={data.monthlyBudgetMicros}
              status={data.pacingStatus}
              currency={data.currency}
            />

            <KpiGrid columns={5}>
              <KpiCard
                label="Monthly Budget Target"
                value={fmtMoneyCompact(data.monthlyBudgetMicros, data.currency)}
                subValue={`Pacing ${(data.pacingRatio * 100).toFixed(0)}% (${data.pacingStatus})`}
              />
              <KpiCard
                label="MTD Spend (Excl. VAT)"
                value={fmtMoneyCompact(data.spentToDateMicros, data.currency)}
                subValue={`Expected ${fmtMoneyCompact(data.expectedToDateMicros, data.currency)}`}
              />
              <KpiCard
                label="MTD Effective (Incl. VAT)"
                value={fmtMoneyCompact(data.spentWithVatToDateMicros, data.currency)}
                subValue={`+${fmtPctDirect(data.vatTaxPct, 1)} billing tax`}
              />
              <KpiCard
                label="Projected EOM Spend (VAT)"
                value={fmtMoneyCompact(data.projectedMonthEndSpendWithVatMicros, data.currency)}
                subValue={`Raw ${fmtMoneyCompact(data.projectedMonthEndSpendMicros, data.currency)}`}
              />
              <KpiCard
                label="Projected EOM Net Rev"
                value={fmtMoneyCompact(data.projectedMonthEndRevenueMicros, data.currency)}
                subValue="Based on 7d run-rate"
              />
            </KpiGrid>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {data.movingAverages.map((m) => (
                <div
                  key={m.windowDays}
                  className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-3.5 py-2.5 text-xs tabular-nums"
                >
                  <div>
                    <div className="font-semibold text-foreground">{m.windowDays}-Day Trailing Avg</div>
                    <div className="text-[11px] text-muted-foreground">
                      Spend {fmtMoneyCompact(m.avgDailySpendMicros, data.currency)}/d · Rev{' '}
                      {fmtMoneyCompact(m.avgDailyRevenueMicros, data.currency)}/d
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-muted-foreground">True ROAS</div>
                    <div className="font-mono text-sm font-semibold text-emerald-500">
                      {fmtRoas(m.avgTrueRoas)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </SectionCard>

      <ChartCard
        title="3 / 7 / 14-Day Moving Average Run-Rate"
        description="Compares trailing daily ad spend and recognized net revenue across short & medium windows"
        isLoading={query.isLoading && !data}
        isEmpty={maChartData.length === 0}
        heightClassName="h-[240px]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={maChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="window" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <RechartsTooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="dailySpend" name="Avg Daily Spend" fill="#6366f1" radius={[3, 3, 0, 0]} />
            <Bar
              dataKey="dailyRevenue"
              name="Avg Daily Net Revenue"
              fill="#10b981"
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
