import type { AuctionInsightsResponse, Platform } from '@adpilot/shared';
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
import { ChartCard, DataTable, ErrorState, type DataTableColumn } from '@/shared/patterns';
import { fmtPct } from '@/shared/utils/format';
import { useAuctionInsights } from '../queries';

type AuctionRow = AuctionInsightsResponse['data'][number];

export function AuctionInsightsTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const query = useAuctionInsights(platform, filters);
  const rows = query.data?.data ?? [];

  const chartData = useMemo(
    () =>
      rows.slice(0, 8).map((r) => ({
        domain: r.competitorDomain,
        impressionShare: Number((r.impressionShare * 100).toFixed(1)),
        overlapRate: Number((r.overlapRate * 100).toFixed(1)),
        outrankingShare: Number((r.outrankingShare * 100).toFixed(1)),
      })),
    [rows],
  );

  const columns = useMemo<DataTableColumn<AuctionRow>[]>(
    () => [
      { id: 'competitorDomain', header: 'Competitor Domain', accessorKey: 'competitorDomain' },
      {
        id: 'impressionShare',
        header: 'Impression Share',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.impressionShare, 1),
      },
      {
        id: 'overlapRate',
        header: 'Overlap Rate',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.overlapRate, 1),
      },
      {
        id: 'outrankingShare',
        header: 'Outranking Share',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.outrankingShare, 1),
      },
    ],
    [],
  );

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <ChartCard
        title="Auction Overlap & Outranking"
        description="How often competitors appear in the same Google Search auctions"
        isLoading={query.isLoading && rows.length === 0}
        isEmpty={rows.length === 0}
        heightClassName="h-[300px]"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="domain" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis unit="%" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <RechartsTooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="impressionShare" name="Impression Share %" fill="#4285F4" radius={[4, 4, 0, 0]} />
            <Bar dataKey="overlapRate" name="Overlap %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            <Bar dataKey="outrankingShare" name="Outranking %" fill="#10b981" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <DataTable columns={columns} data={rows} isLoading={query.isLoading && rows.length === 0} />
    </div>
  );
}
