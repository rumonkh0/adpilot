import type { CohortRetentionRow } from '@adpilot/shared';
import React, { useMemo, useState } from 'react';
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
import { useGlobalFilters } from '@/core/workspace';
import {
  ChartCard,
  DataTable,
  ErrorState,
  KpiCard,
  KpiGrid,
  MoneyCell,
  SectionCard,
  SignedMoneyCell,
  type DataTableColumn,
} from '@/shared/patterns';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import {
  fmtInt,
  fmtMoneyCompact,
  fmtPctDirect,
  fmtRoas,
  fmtSignedMoneyCompact,
  microsToChartNumber,
} from '@/shared/utils/format';
import { useCohorts } from '../queries';

export function CohortsTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [months, setMonths] = useState(12);
  const query = useCohorts(filters.from, filters.to, months);
  const data = query.data;
  const currency = data?.currency ?? 'USD';

  const chartData = useMemo(
    () =>
      (data?.cohorts ?? []).map((c) => ({
        month: c.cohortMonth,
        m0: microsToChartNumber(c.revenueByMonthOffset['+0m'] ?? '0'),
        m1: microsToChartNumber(c.revenueByMonthOffset['+1m'] ?? '0'),
        m3: microsToChartNumber(c.revenueByMonthOffset['+3m'] ?? '0'),
        m6: microsToChartNumber(c.revenueByMonthOffset['+6m'] ?? '0'),
      })),
    [data],
  );

  const columns = useMemo<DataTableColumn<CohortRetentionRow>[]>(
    () => [
      {
        id: 'cohortMonth',
        header: 'Cohort Month',
        cell: ({ row }) => <span className="font-mono font-medium">{row.original.cohortMonth}</span>,
      },
      {
        id: 'customersCount',
        header: 'Customers',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.customersCount),
      },
      {
        id: 'repeatRatePct',
        header: 'Repeat %',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono font-semibold text-emerald-500">
            {fmtPctDirect(row.original.repeatRatePct, 1)}
          </span>
        ),
      },
      {
        id: 'ltvGrossProfitMicros',
        header: 'LTV (Gross Profit)',
        align: 'right',
        cell: ({ row }) => (
          <SignedMoneyCell micros={row.original.ltvGrossProfitMicros} currency={currency} compact />
        ),
      },
      {
        id: 'm0',
        header: '+0m Rev',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.revenueByMonthOffset['+0m'] ?? '0'} currency={currency} compact />
        ),
      },
      {
        id: 'm1',
        header: '+1m Rev',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.revenueByMonthOffset['+1m'] ?? '0'} currency={currency} compact />
        ),
      },
      {
        id: 'm3',
        header: '+3m Rev',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.revenueByMonthOffset['+3m'] ?? '0'} currency={currency} compact />
        ),
      },
      {
        id: 'm6',
        header: '+6m Rev',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.revenueByMonthOffset['+6m'] ?? '0'} currency={currency} compact />
        ),
      },
      {
        id: 'cumulativeNetRevenueMicros',
        header: 'Total Revenue',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.cumulativeNetRevenueMicros} currency={currency} compact />
        ),
      },
    ],
    [currency],
  );

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground">
          Customer retention &amp; lifetime value bucketed by acquisition month against Meta/Google nCAC
        </div>
        <Select value={String(months)} onValueChange={(v) => setMonths(Number(v))}>
          <SelectTrigger className="h-8 w-[150px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="6">Last 6 months</SelectItem>
            <SelectItem value="12">Last 12 months</SelectItem>
            <SelectItem value="24">Last 24 months</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <KpiGrid columns={5}>
        <KpiCard
          label="Acquired Customers"
          loading={query.isLoading && !data}
          value={data ? fmtInt(data.summary.totalCustomers) : '—'}
          subValue={
            data ? `${fmtPctDirect(data.summary.newCustomerOrderSharePct, 1)} new order share` : undefined
          }
        />
        <KpiCard
          label="Repeat Customer Rate"
          loading={query.isLoading && !data}
          value={data ? fmtPctDirect(data.summary.repeatCustomerRatePct, 1) : '—'}
        />
        <KpiCard
          label="Avg LTV (Gross Profit)"
          loading={query.isLoading && !data}
          value={data ? fmtSignedMoneyCompact(data.summary.averageLtvGrossProfitMicros, currency) : '—'}
        />
        <KpiCard
          metric="ncacMicros"
          loading={query.isLoading && !data}
          value={data ? fmtMoneyCompact(data.summary.blendedNcacMicros, currency) : '—'}
        />
        <KpiCard
          label="LTV : nCAC & Payback"
          loading={query.isLoading && !data}
          value={data?.summary.ltvToCacRatio ? fmtRoas(data.summary.ltvToCacRatio) : '—'}
          subValue={
            data?.summary.estimatedPaybackDays
              ? `Payback ~${data.summary.estimatedPaybackDays} days`
              : undefined
          }
        />
      </KpiGrid>

      <ChartCard
        title="Cohort Revenue Retention (+0m / +1m / +3m / +6m)"
        description="Revenue generated by each monthly cohort over customer tenure"
        isLoading={query.isLoading && !data}
        isEmpty={chartData.length === 0}
        heightClassName="h-[280px]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <RechartsTooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="m0" name="+0m (Month 1)" stackId="rev" fill="#6366f1" />
            <Bar dataKey="m1" name="+1m" stackId="rev" fill="#10b981" />
            <Bar dataKey="m3" name="+3m" stackId="rev" fill="#06b6d4" />
            <Bar dataKey="m6" name="+6m" stackId="rev" fill="#f59e0b" />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <SectionCard title="Monthly Cohort Matrix" description="Recognized net revenue by month offset">
        <DataTable columns={columns} data={data?.cohorts ?? []} isLoading={query.isLoading} />
      </SectionCard>
    </div>
  );
}
