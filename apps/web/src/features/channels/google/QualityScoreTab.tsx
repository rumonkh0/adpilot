import type { Platform, QualityScoreResponse } from '@adpilot/shared';
import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  MoneyCell,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import { Skeleton } from '@/shared/ui';
import { fmtDecimal } from '@/shared/utils/format';
import { useQualityScore } from '../queries';

type LowScoreKeyword = QualityScoreResponse['lowScoreKeywords'][number];

function ComponentBar({
  label,
  counts,
}: {
  label: string;
  counts: Record<string, number>;
}): React.ReactElement {
  const below = counts['BELOW_AVERAGE'] ?? 0;
  const avg = counts['AVERAGE'] ?? 0;
  const above = counts['ABOVE_AVERAGE'] ?? 0;
  const total = Math.max(1, below + avg + above);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {below} below · {avg} avg · {above} above
        </span>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="bg-rose-500" style={{ width: `${(below / total) * 100}%` }} />
        <div className="bg-amber-400" style={{ width: `${(avg / total) * 100}%` }} />
        <div className="bg-emerald-500" style={{ width: `${(above / total) * 100}%` }} />
      </div>
    </div>
  );
}

export function QualityScoreTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const query = useQualityScore(platform, filters);
  const data = query.data;

  const columns = useMemo<DataTableColumn<LowScoreKeyword>[]>(
    () => [
      {
        id: 'text',
        header: 'Keyword',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="font-medium text-foreground">{row.original.text}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.matchType}
            </div>
          </div>
        ),
      },
      {
        id: 'qualityScore',
        header: 'QS',
        align: 'right',
        cell: ({ row }) => (
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-500/15 text-xs font-semibold text-rose-500">
            {row.original.qualityScore}
          </span>
        ),
      },
      {
        id: 'expectedCtr',
        header: 'Exp. CTR',
        cell: ({ row }) => <StatusBadge status={row.original.expectedCtr ?? 'AVERAGE'} />,
      },
      {
        id: 'adRelevance',
        header: 'Ad Relevance',
        cell: ({ row }) => <StatusBadge status={row.original.adRelevance ?? 'AVERAGE'} />,
      },
      {
        id: 'landingPageExperience',
        header: 'Landing Page',
        cell: ({ row }) => (
          <StatusBadge status={row.original.landingPageExperience ?? 'AVERAGE'} />
        ),
      },
      {
        id: 'costMicros',
        header: 'Spend',
        align: 'right',
        cell: ({ row }) => <MoneyCell micros={row.original.costMicros} currency="USD" />,
      },
      {
        id: 'conversions',
        header: 'Conv.',
        align: 'right',
        cell: ({ row }) => fmtDecimal(row.original.conversions),
      },
    ],
    [],
  );

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          <KpiCard
            metric="qualityScore"
            loading={query.isLoading && !data}
            value={data ? `${data.spendWeightedQualityScore.toFixed(1)} / 10` : '—'}
            subValue="Spend-weighted across active keywords"
          />

          <SectionCard title="Diagnostic Components" description="Share of keywords by rating">
            {query.isLoading && !data ? (
              <Skeleton className="h-28 w-full" />
            ) : data ? (
              <div className="space-y-4">
                <ComponentBar
                  label="Expected CTR"
                  counts={data.componentBreakdown.expectedCtr}
                />
                <ComponentBar
                  label="Ad Relevance"
                  counts={data.componentBreakdown.adRelevance}
                />
                <ComponentBar
                  label="Landing Page Experience"
                  counts={data.componentBreakdown.landingPageExperience}
                />
              </div>
            ) : null}
          </SectionCard>
        </div>

        <div className="lg:col-span-2">
          <ChartCard
            title="Quality Score Distribution"
            description="Keyword count across 1–10 Quality Score buckets"
            isLoading={query.isLoading && !data}
            isEmpty={!data || data.distribution.length === 0}
            heightClassName="h-[290px]"
          >
            {data && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.distribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="score" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <RechartsTooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as { score: number; keywordCount: number };
                      return (
                        <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                          <div className="font-medium">Score {pt.score}/10</div>
                          <div className="tabular-nums text-muted-foreground">
                            {pt.keywordCount} keywords
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="keywordCount" fill="#4285F4" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>
      </div>

      <SectionCard
        title="Low Quality Score Keywords"
        description="Keywords scoring below target threshold that inflate CPC"
      >
        <DataTable
          columns={columns}
          data={data?.lowScoreKeywords ?? []}
          isLoading={query.isLoading && !data}
          emptyTitle="No low quality score keywords"
          emptyDescription="All keywords in the selected scope are healthy."
        />
      </SectionCard>
    </div>
  );
}
