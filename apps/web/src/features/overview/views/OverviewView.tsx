import { StickyNote, X } from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';
import { useGlobalFilters } from '@/core/workspace';
import { TimeseriesChart, type TimeseriesMetricKey } from '@/shared/charts';
import { ChartCard, ErrorState, PageShell } from '@/shared/patterns';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/shared/ui';
import { AnnotationDialog } from '../components/AnnotationDialog';
import { CampaignRankingCard } from '../components/CampaignRankingCard';
import { OverviewKpiGrid } from '../components/OverviewKpiGrid';
import { PacingAndAlertsCard } from '../components/PacingAndAlertsCard';
import { PlatformComparisonCard } from '../components/PlatformComparisonCard';
import { UnitEconomicsStrip } from '../components/UnitEconomicsStrip';
import {
  useDeleteAnnotationMutation,
  useOverview,
  useOverviewTimeseries,
} from '../queries';

export function OverviewView(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [metric, setMetric] = useState<TimeseriesMetricKey>('costMicros');
  const [splitByPlatform, setSplitByPlatform] = useState(true);
  const [annotationOpen, setAnnotationOpen] = useState(false);

  const overviewQuery = useOverview(filters);
  const timeseriesQuery = useOverviewTimeseries(
    filters,
    splitByPlatform ? 'platform' : 'none',
  );
  const deleteAnnotation = useDeleteAnnotationMutation();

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
        <>
          <OverviewKpiGrid data={overview} isLoading={overviewQuery.isLoading} />
          <UnitEconomicsStrip data={overview} />
        </>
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
                <SelectItem value="cpcMicros">CPC</SelectItem>
                <SelectItem value="cpmMicros">CPM</SelectItem>
                <SelectItem value="cpaMicros">CPA</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
              onClick={() => setAnnotationOpen(true)}
            >
              <StickyNote className="h-3.5 w-3.5" />
              Add Note
            </Button>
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

      {ts && ts.annotations.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">Notes:</span>
          {ts.annotations.map((ann) => (
            <span
              key={ann.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-foreground"
            >
              <span className="font-mono text-amber-500">{ann.date}</span>
              <span>{ann.text}</span>
              <button
                type="button"
                aria-label={`Delete annotation ${ann.text}`}
                onClick={() =>
                  void deleteAnnotation
                    .mutateAsync(ann.id)
                    .then(() => toast.success('Annotation deleted.'))
                }
                className="text-muted-foreground hover:text-rose-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <AnnotationDialog
        open={annotationOpen}
        onOpenChange={setAnnotationOpen}
        defaultDate={filters.to}
      />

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
