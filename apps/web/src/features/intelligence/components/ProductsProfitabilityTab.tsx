import type { ProductProfitabilityItem } from '@adpilot/shared';
import React, { useMemo } from 'react';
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
  MoneyCell,
  SectionCard,
  SignedMoneyCell,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge } from '@/shared/ui';
import { fmtInt, microsToChartNumber } from '@/shared/utils/format';
import { useProductsProfitability } from '../queries';

export function ProductsProfitabilityTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const query = useProductsProfitability(filters.from, filters.to, 50);
  const data = query.data;
  const currency = data?.currency ?? 'USD';

  const chartData = useMemo(
    () =>
      (data?.data ?? []).slice(0, 12).map((row) => ({
        sku: row.sku,
        netRevenue: microsToChartNumber(row.netRevenueMicros),
        directAdSpend: microsToChartNumber(row.directAdSpendMicros),
        netProfitAfterAds: microsToChartNumber(row.netProfitAfterAdsMicros),
      })),
    [data],
  );

  const columns = useMemo<DataTableColumn<ProductProfitabilityItem>[]>(
    () => [
      {
        id: 'sku',
        header: 'SKU',
        cell: ({ row }) => (
          <div>
            <div className="font-mono font-medium text-foreground">{row.original.sku}</div>
            <div className="text-[11px] text-muted-foreground">{row.original.name}</div>
          </div>
        ),
      },
      {
        id: 'stockQuantity',
        header: 'Stock',
        align: 'right',
        cell: ({ row }) => (
          <Badge variant={row.original.stockQuantity <= 0 ? 'danger' : 'outline'}>
            {fmtInt(row.original.stockQuantity)}
          </Badge>
        ),
      },
      {
        id: 'activeAdsCount',
        header: 'Active Ads',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.activeAdsCount),
      },
      {
        id: 'unitsSold',
        header: 'Units Sold',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.unitsSold),
      },
      {
        id: 'netRevenueMicros',
        header: 'Net Revenue',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.netRevenueMicros} currency={currency} compact />
        ),
      },
      {
        id: 'cogsMicros',
        header: 'COGS',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.cogsMicros} currency={currency} compact />
        ),
      },
      {
        id: 'directAdSpendMicros',
        header: 'Direct Ad Spend',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.directAdSpendMicros} currency={currency} compact />
        ),
      },
      {
        id: 'netProfitAfterAdsMicros',
        header: 'Net Profit After Ads',
        align: 'right',
        cell: ({ row }) => (
          <SignedMoneyCell
            micros={row.original.netProfitAfterAdsMicros}
            currency={currency}
            compact
          />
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
      <ChartCard
        title="SKU Revenue vs. Direct Ad Spend & Net Profit"
        description="Joins recognized line items with ad-to-product links and AD-level Meta/Google daily ad spend"
        isLoading={query.isLoading && !data}
        isEmpty={chartData.length === 0}
        heightClassName="h-[280px]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="sku" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <RechartsTooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="netRevenue" name="Net Revenue" fill="#6366f1" radius={[3, 3, 0, 0]} />
            <Bar dataKey="directAdSpend" name="Direct Ad Spend" fill="#f59e0b" radius={[3, 3, 0, 0]} />
            <Bar
              dataKey="netProfitAfterAds"
              name="Net Profit After Ads"
              fill="#10b981"
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <SectionCard
        title="SKU Ad Profitability"
        description="Recognized net revenue, COGS, directly linked Google/Meta ad spend, stock level, and active ads per SKU"
      >
        <DataTable columns={columns} data={data?.data ?? []} isLoading={query.isLoading} />
      </SectionCard>
    </div>
  );
}
