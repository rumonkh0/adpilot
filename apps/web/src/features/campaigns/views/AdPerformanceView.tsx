import type { AdPerformanceEntityParams, CampaignTableRow } from '@adpilot/shared';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { getPlatformConfig } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { TimeseriesChart, type TimeseriesMetricKey } from '@/shared/charts';
import {
  ChartCard,
  DataTable,
  EmptyState,
  ErrorState,
  KpiCard,
  KpiGrid,
  MoneyCell,
  PageShell,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/shared/ui';
import { fmtDecimal, fmtInt, fmtMoney, fmtPct, fmtRoas } from '@/shared/utils/format';
import { adPerformancePath } from '../model';
import { useAdPerformance, useAdsInGroup } from '../queries';

const trendOptions = [
  { key: 'costMicros', label: 'Spend' },
  { key: 'impressions', label: 'Impressions' },
  { key: 'clicks', label: 'Clicks' },
  { key: 'conversions', label: 'Conversions' },
  { key: 'conversionValueMicros', label: 'Conversion value' },
  { key: 'cpaMicros', label: 'CPA' },
] as const satisfies ReadonlyArray<{ key: TimeseriesMetricKey; label: string }>;

const adColumns: DataTableColumn<CampaignTableRow>[] = [
  {
    id: 'name',
    header: 'Ad',
    cell: ({ row }) => (
      <Link className="font-medium hover:underline" to={adPerformancePath('AD', row.original.id)}>
        {row.original.name}
      </Link>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    id: 'spend',
    header: 'Spend',
    align: 'right',
    cell: ({ row }) => (
      <MoneyCell
        currency={row.original.currency}
        micros={row.original.hasMetrics === false ? null : row.original.metrics.costMicros}
      />
    ),
  },
  {
    id: 'impressions',
    header: 'Impressions',
    align: 'right',
    cell: ({ row }) =>
      row.original.hasMetrics === false ? '—' : fmtInt(row.original.metrics.impressions),
  },
  {
    id: 'clicks',
    header: 'Clicks',
    align: 'right',
    cell: ({ row }) =>
      row.original.hasMetrics === false ? '—' : fmtInt(row.original.metrics.clicks),
  },
  {
    id: 'conversions',
    header: 'Conversions',
    align: 'right',
    cell: ({ row }) =>
      row.original.hasMetrics === false ? '—' : fmtDecimal(row.original.metrics.conversions),
  },
  {
    id: 'cpa',
    header: 'CPA',
    align: 'right',
    cell: ({ row }) => (
      <MoneyCell micros={row.original.metrics.cpaMicros} currency={row.original.currency} />
    ),
  },
];

function AdsInGroup({ groupId }: { groupId: string }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const query = useAdsInGroup(groupId, filters);

  return (
    <SectionCard title="Ads in this group">
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={adColumns}
          data={query.data?.pages.flatMap((page) => page.data) ?? []}
          isLoading={query.isLoading}
          emptyTitle="No ads synced for this group"
          emptyDescription="Sync campaign structure to import its ads."
          hasMore={query.hasNextPage}
          isLoadingMore={query.isFetchingNextPage}
          onLoadMore={() => void query.fetchNextPage()}
        />
      )}
    </SectionCard>
  );
}

export function AdPerformanceView({ type, id }: AdPerformanceEntityParams): React.ReactElement {
  const { filters } = useGlobalFilters();
  const query = useAdPerformance({ type, id }, filters);
  const [metric, setMetric] = useState<TimeseriesMetricKey>('costMicros');
  const data = query.data;
  const totals = data?.totals;
  const previous = data?.previousTotals;
  const cfg = data && getPlatformConfig(data.entity.platform);
  const label = type === 'AD' ? 'Ad' : (cfg?.adGroupLabel ?? 'Ad group');
  const currency = data?.currency ?? 'USD';
  const money = (value?: string | null) => (value == null ? '—' : fmtMoney(value, currency));
  const previousValue = (value?: string | null) =>
    previous && value && value !== '—' ? `Previous period: ${value}` : undefined;

  return (
    <PageShell
      title={data?.entity.name ?? `${label} performance`}
      description={data && `${cfg?.label} · ${label} · ${data.entity.accountName}`}
      hidePlatformFilter
      hideAccountFilter
      actions={data && <StatusBadge status={data.entity.status} />}
    >
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {query.isLoading && <Skeleton className="h-80" />}
      {data && (
        <>
          <nav
            aria-label="Ad hierarchy"
            className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"
          >
            <Link
              className="hover:underline"
              to={`/channels/${data.entity.platform.toLowerCase()}?tab=campaigns`}
            >
              {cfg?.shortLabel} campaigns
            </Link>
            <Link className="hover:underline" to={`/campaigns/${data.entity.campaignId}`}>
              {data.entity.campaignName}
            </Link>
            {data.entity.adGroup && (
              <Link
                className="hover:underline"
                to={adPerformancePath('AD_GROUP', data.entity.adGroup.id)}
              >
                {data.entity.adGroup.name}
              </Link>
            )}
          </nav>
          {totals ? (
            <>
              <KpiGrid>
                <KpiCard
                  metric="costMicros"
                  value={money(totals.costMicros)}
                  subValue={previousValue(money(previous?.costMicros))}
                />
                <KpiCard
                  metric="impressions"
                  value={fmtInt(totals.impressions)}
                  subValue={previousValue(fmtInt(previous?.impressions))}
                />
                <KpiCard
                  metric="clicks"
                  value={fmtInt(totals.clicks)}
                  subValue={previousValue(fmtInt(previous?.clicks))}
                />
                <KpiCard
                  metric="ctr"
                  value={fmtPct(totals.ctr)}
                  subValue={previousValue(fmtPct(previous?.ctr))}
                />
                <KpiCard
                  metric="conversions"
                  value={fmtDecimal(totals.conversions)}
                  subValue={previousValue(fmtDecimal(previous?.conversions))}
                />
                <KpiCard
                  metric="cpaMicros"
                  value={money(totals.cpaMicros)}
                  subValue={previousValue(money(previous?.cpaMicros))}
                />
                <KpiCard
                  metric="cpcMicros"
                  value={money(totals.cpcMicros)}
                  subValue={previousValue(money(previous?.cpcMicros))}
                />
                <KpiCard
                  metric="roas"
                  label="Platform ROAS"
                  value={fmtRoas(totals.roas)}
                  subValue={previousValue(fmtRoas(previous?.roas))}
                />
              </KpiGrid>
              <ChartCard
                title="Daily performance"
                isEmpty={metric === 'cpaMicros' && [...data.series, ...data.previousSeries].every(
                  (point) => point.cpaMicros === null,
                )}
                emptyTitle="No CPA for this period"
                emptyDescription="Cost per acquisition requires at least one reported conversion."
                description="Metrics from the connected ad platform."
                actions={
                  <Select
                    value={metric}
                    onValueChange={(value) => setMetric(value as TimeseriesMetricKey)}
                  >
                    <SelectTrigger aria-label="Daily performance metric" className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {trendOptions.map(({ key, label: optionLabel }) => (
                        <SelectItem value={key} key={key}>
                          {optionLabel}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                }
              >
                <TimeseriesChart
                  series={data.series}
                  previousSeries={data.previousSeries}
                  annotations={data.annotations}
                  currency={data.currency}
                  metric={metric}
                  period={data.period}
                />
              </ChartCard>
            </>
          ) : (
            <EmptyState
              title="No performance metrics synced"
              description="Select another date range or run a metrics sync for this account."
            />
          )}
          {type === 'AD_GROUP' && <AdsInGroup groupId={id} />}
        </>
      )}
    </PageShell>
  );
}
