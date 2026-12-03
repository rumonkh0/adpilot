import React, { useState } from 'react';
import { useGlobalFilters } from '@/core/workspace';
import { TimeseriesChart, type TimeseriesMetricKey } from '@/shared/charts';
import { ChartCard, ErrorState, PageShell } from '@/shared/patterns';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/shared/ui';
import { CampaignRankingCard } from '../components/CampaignRankingCard';
import { OverviewKpiGrid } from '../components/OverviewKpiGrid';
import { PacingAndAlertsCard } from '../components/PacingAndAlertsCard';
import { PlatformComparisonCard } from '../components/PlatformComparisonCard';
import { useOverview, useOverviewTimeseries } from '../queries';

export function OverviewView(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [metric, setMetric] = useState<TimeseriesMetricKey>('costMicros');
  const [splitByPlatform, setSplitByPlatform] = useState(true);

  const overviewQuery = useOverview(filters);
  const timeseriesQuery = useOverviewTimeseries(
    filters,
    splitByPlatform ? 'platform' : 'none',
  );

  const overview = overviewQuery.data;
  const ts = timeseriesQuery.data;

  return (
    <PageShell
      title="Executive Overview"
      description="Unified Google Ads and Meta Ads performance, pacing, and platform comparison."
    >
      {overviewQuery.isError ? (
        <ErrorState
          error={overviewQuery.error}
          onRetry={() => void overviewQuery.refetch()}
          title="Unable to load executive overview"
        />
      ) : (
        <OverviewKpiGrid data={overview} isLoading={overviewQuery.isLoading} />
      )}

      <ChartCard
        title="Performance Trend"
        description="Daily metrics with annotations and optional platform split"
        isLoading={timeseriesQuery.isLoading && !ts}
        isError={timeseriesQuery.isError}
        error={timeseriesQuery.error}
        onRetry={() => void timeseriesQuery.refetch()}
        isEmpty={!ts || ts.series.length === 0}
        heightClassName="h-[320px]"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <Switch
                checked={splitByPlatform}
                onCheckedChange={(checked) => setSplitByPlatform(checked)}
              />
              <span>Split by platform</span>
            </label>
            <Select
              value={metric}
              onValueChange={(v) => setMetric(v as TimeseriesMetricKey)}
            >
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
                <SelectItem value="cpaMicros">CPA</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      >
        {ts && (
          <TimeseriesChart
            series={ts.series}
            previousSeries={ts.previousSeries}
            annotations={ts.annotations}
            currency={ts.currency}
            metric={metric}
            groupByPlatform={splitByPlatform}
          />
        )}
      </ChartCard>

      {overview && (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <PlatformComparisonCard
              byPlatform={overview.byPlatform}
              currency={overview.currency}
            />
            <PacingAndAlertsCard
              pacing={overview.pacing}
              alerts={overview.alerts}
              currency={overview.currency}
            />
          </div>

          <CampaignRankingCard
            topCampaigns={overview.topCampaigns}
            bottomCampaigns={overview.bottomCampaigns}
          />
        </>
      )}
    </PageShell>
  );
}
