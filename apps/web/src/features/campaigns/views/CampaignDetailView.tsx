import { ArrowLeft, ShieldCheck } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPlatformConfig } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { TimeseriesChart, type TimeseriesMetricKey } from '@/shared/charts';
import {
  ChartCard,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  KpiCard,
  KpiGrid,
  MoneyCell,
  PlatformBadge,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/shared/ui';
import { fmtMoney } from '@/shared/utils/format';
import type { CampaignDetailAdGroup } from '../model';
import { useCampaignDetail, useCampaignTimeseries } from '../queries';

export function CampaignDetailView({
  campaignId,
}: {
  campaignId: string;
}): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [metric, setMetric] = useState<TimeseriesMetricKey>('costMicros');

  const detailQuery = useCampaignDetail(campaignId);
  const tsQuery = useCampaignTimeseries(campaignId, filters);

  const campaign = detailQuery.data;
  const ts = tsQuery.data;

  const adGroupColumns = useMemo<DataTableColumn<CampaignDetailAdGroup>[]>(
    () => [
      {
        id: 'name',
        header: campaign ? getPlatformConfig(campaign.platform).adGroupLabel : 'Ad Group',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="font-medium text-foreground">{row.original.name}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              ext: {row.original.externalId}
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: 'dailyBudgetMicros',
        header: 'Daily Budget',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.dailyBudgetMicros}
            currency={campaign?.currency ?? 'USD'}
          />
        ),
      },
      {
        id: 'learningStatus',
        header: 'Learning',
        cell: ({ row }) =>
          row.original.learningStatus ? (
            <StatusBadge status={row.original.learningStatus} />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
    ],
    [campaign],
  );

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-1/2" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (detailQuery.isError) {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link to="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </Link>
        </Button>
        <ErrorState
          error={detailQuery.error}
          onRetry={() => void detailQuery.refetch()}
          title="Unable to load campaign detail"
        />
      </div>
    );
  }

  if (!campaign) {
    return (
      <EmptyState
        title="Campaign not found"
        description="The requested campaign does not exist."
      />
    );
  }

  const platformCfg = getPlatformConfig(campaign.platform);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <Link
            to={`/channels/${platformCfg.slug}`}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {platformCfg.label}</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{campaign.name}</h1>
            <PlatformBadge platform={campaign.platform} />
            <StatusBadge status={campaign.status} />
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-muted-foreground">
            <span>externalId: {campaign.externalId}</span>
            {campaign.channelType && <span>channel: {campaign.channelType}</span>}
            {campaign.objective && <span>objective: {campaign.objective}</span>}
          </div>
        </div>

        <Badge variant="outline" className="gap-1.5 px-3 py-1.5 text-xs">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          <span>Guarded edits unlock in Phase 2</span>
        </Badge>
      </div>

      <KpiGrid columns={4}>
        <KpiCard
          label="Daily Budget"
          value={
            campaign.dailyBudgetMicros
              ? fmtMoney(campaign.dailyBudgetMicros, campaign.currency)
              : '—'
          }
          subValue={campaign.currency}
        />
        <KpiCard
          label="Lifetime Budget"
          value={
            campaign.lifetimeBudgetMicros
              ? fmtMoney(campaign.lifetimeBudgetMicros, campaign.currency)
              : 'Not set'
          }
        />
        <KpiCard
          label="Bidding Strategy"
          value={campaign.biddingStrategy ? campaign.biddingStrategy.replace(/_/g, ' ') : '—'}
        />
        <KpiCard
          label={platformCfg.adGroupPluralLabel}
          value={String(campaign.adGroups.length)}
          subValue={
            platformCfg.supportsKeywords
              ? `${campaign.negativeKeywords.length} negative keywords`
              : undefined
          }
        />
      </KpiGrid>

      <FilterBar hidePlatform />

      <ChartCard
        title="Campaign Trend"
        description="Daily entity performance in the selected date window"
        isLoading={tsQuery.isLoading && !ts}
        isError={tsQuery.isError}
        error={tsQuery.error}
        onRetry={() => void tsQuery.refetch()}
        isEmpty={!ts || ts.series.length === 0}
        heightClassName="h-[300px]"
        actions={
          <Select value={metric} onValueChange={(v) => setMetric(v as TimeseriesMetricKey)}>
            <SelectTrigger className="h-8 w-[145px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="costMicros">Ad Spend</SelectItem>
              <SelectItem value="conversionValueMicros">Conv. Value</SelectItem>
              <SelectItem value="conversions">Conversions</SelectItem>
              <SelectItem value="roas">ROAS</SelectItem>
              <SelectItem value="clicks">Clicks</SelectItem>
              <SelectItem value="ctr">CTR</SelectItem>
            </SelectContent>
          </Select>
        }
      >
        {ts && (
          <TimeseriesChart
            series={ts.series}
            previousSeries={ts.previousSeries}
            annotations={ts.annotations}
            currency={ts.currency}
            metric={metric}
            groupByPlatform={false}
          />
        )}
      </ChartCard>

      <SectionCard
        title={platformCfg.adGroupPluralLabel}
        description={`Child ${platformCfg.adGroupPluralLabel.toLowerCase()} configured under this campaign`}
      >
        <DataTable columns={adGroupColumns} data={campaign.adGroups} />
      </SectionCard>

      {platformCfg.supportsKeywords && (
        <SectionCard
          title="Negative Keywords"
          description="Campaign-level exclusions preventing wasted search spend"
        >
          {campaign.negativeKeywords.length === 0 ? (
            <EmptyState
              title="No negative keywords"
              description="No campaign-level negative keywords are currently attached."
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {campaign.negativeKeywords.map((neg) => (
                <div
                  key={neg.id}
                  className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs"
                >
                  <span className="font-medium text-foreground">{neg.text}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {neg.matchType}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
