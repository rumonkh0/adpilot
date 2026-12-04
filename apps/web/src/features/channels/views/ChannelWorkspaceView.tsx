import type { Platform } from '@adpilot/shared';
import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getPlatformConfig, type ChannelTabId } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { TimeseriesChart, type TimeseriesMetricKey } from '@/shared/charts';
import { ChartCard, ErrorState, KpiCard, KpiGrid, PageShell } from '@/shared/patterns';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui';
import { fmtDecimal, fmtInt, fmtMoneyCompact, fmtPct, fmtRoas } from '@/shared/utils/format';
import { ChannelBreakdownsTab } from '../components/ChannelBreakdownsTab';
import { ChannelCampaignsTab } from '../components/ChannelCampaignsTab';
import { AuctionInsightsTab } from '../google/AuctionInsightsTab';
import { QualityScoreTab } from '../google/QualityScoreTab';
import { SearchTermsTab } from '../google/SearchTermsTab';
import { CreativeFatigueTab } from '../meta/CreativeFatigueTab';
import { CreativesTab } from '../meta/CreativesTab';
import { PlatformAssetsTab } from '../components/PlatformAssetsTab';
import { BudgetForecastCard } from '@/features/intelligence/components/BudgetForecastCard';
import { useChannelOverview, useChannelTimeseries } from '../queries';

/**
 * Open/Closed Tab Registry: each ChannelTabId resolves cleanly to its component
 * without sprawling platform if/else chains.
 */
const TAB_COMPONENTS: Record<ChannelTabId, React.ComponentType<{ platform: Platform }>> = {
  campaigns: ChannelCampaignsTab,
  breakdowns: ChannelBreakdownsTab,
  'search-terms': SearchTermsTab,
  'quality-score': QualityScoreTab,
  'auction-insights': AuctionInsightsTab,
  creatives: CreativesTab,
  'creative-fatigue': CreativeFatigueTab,
  assets: PlatformAssetsTab,
};

export function ChannelWorkspaceView({
  platform,
}: {
  platform: Platform;
}): React.ReactElement {
  const cfg = getPlatformConfig(platform);
  const { filters } = useGlobalFilters();
  const [searchParams, setSearchParams] = useSearchParams();
  const [metric, setMetric] = useState<TimeseriesMetricKey>('costMicros');

  const rawTab = searchParams.get('tab') as ChannelTabId | null;
  const activeTab: ChannelTabId =
    rawTab && cfg.supportedTabs.some((t) => t.id === rawTab)
      ? rawTab
      : cfg.supportedTabs[0]!.id;

  const setActiveTab = (tab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const overviewQuery = useChannelOverview(platform, filters);
  const timeseriesQuery = useChannelTimeseries(platform, filters);
  const overview = overviewQuery.data;
  const ts = timeseriesQuery.data;

  return (
    <PageShell
      title={cfg.label}
      description={`Deep-dive analytics, ${cfg.adGroupPluralLabel.toLowerCase()}, and diagnostics for ${cfg.label}.`}
      hidePlatformFilter
    >
      {overviewQuery.isError ? (
        <ErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      ) : (
        <KpiGrid columns={5}>
          <KpiCard
            metric="costMicros"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtMoneyCompact(overview.totals.costMicros, overview.currency) : '—'}
            deltaPct={overview?.deltaPct?.costMicros}
          />
          <KpiCard
            metric="conversionValueMicros"
            loading={overviewQuery.isLoading && !overview}
            value={
              overview
                ? fmtMoneyCompact(overview.totals.conversionValueMicros, overview.currency)
                : '—'
            }
          />
          <KpiCard
            metric="roas"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtRoas(overview.totals.roas) : '—'}
            deltaPct={overview?.deltaPct?.roas}
          />
          <KpiCard
            metric="conversions"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtDecimal(overview.totals.conversions) : '—'}
            deltaPct={overview?.deltaPct?.conversions}
          />
          <KpiCard
            metric="cpaMicros"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtMoneyCompact(overview.totals.cpaMicros, overview.currency) : '—'}
          />
          <KpiCard
            metric="impressions"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtInt(overview.totals.impressions) : '—'}
          />
          <KpiCard
            metric="ctr"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtPct(overview.totals.ctr) : '—'}
            subValue={overview ? `${fmtInt(overview.totals.clicks)} clicks` : undefined}
          />
          <KpiCard
            metric="cpcMicros"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtMoneyCompact(overview.totals.cpcMicros, overview.currency) : '—'}
          />
          <KpiCard
            metric="cpmMicros"
            loading={overviewQuery.isLoading && !overview}
            value={overview ? fmtMoneyCompact(overview.totals.cpmMicros, overview.currency) : '—'}
          />
        </KpiGrid>
      )}

      <ChartCard
        title={`${cfg.label} Daily Trend`}
        isLoading={timeseriesQuery.isLoading && !ts}
        isError={timeseriesQuery.isError}
        error={timeseriesQuery.error}
        onRetry={() => void timeseriesQuery.refetch()}
        isEmpty={!ts || ts.series.length === 0}
        heightClassName="h-[260px]"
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
              <SelectItem value="cpcMicros">CPC</SelectItem>
              <SelectItem value="cpmMicros">CPM</SelectItem>
              <SelectItem value="cpaMicros">CPA</SelectItem>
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

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap">
          {cfg.supportedTabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {cfg.supportedTabs.map((tab) => {
          const TabComponent = TAB_COMPONENTS[tab.id];
          return (
            <TabsContent key={tab.id} value={tab.id}>
              <TabComponent platform={platform} />
            </TabsContent>
          );
        })}
      </Tabs>

      <BudgetForecastCard platform={platform} accountId={filters.accountId} />
    </PageShell>
  );
}
