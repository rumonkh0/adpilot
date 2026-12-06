import {
  SyncGa4FullRequestSchema,
  type Ga4LandingPageRow,
  type Ga4OverviewResponse,
} from '@adpilot/shared';
import { FilterX, RefreshCw } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { useGlobalFilters } from '@/core/workspace';
import {
  ChartCard,
  DataTable,
  ErrorState,
  KpiCard,
  KpiGrid,
  MoneyCell,
  SectionCard,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@/shared/ui';
import {
  fmtDurationSec,
  fmtInt,
  fmtMoneyCompact,
  fmtPct,
  fmtShortDate,
} from '@/shared/utils/format';
import { useGa4LandingPages, useGa4Overview, useSyncGa4FullMutation } from '../queries';

type ChannelGroupRow = Ga4OverviewResponse['byChannelGroup'][number];
type SourceMediumRow = Ga4OverviewResponse['bySourceMedium'][number];

export function Ga4TrafficTab(): React.ReactElement {
  const { filters } = useGlobalFilters();

  const [channelGroupInput, setChannelGroupInput] = useState('');
  const [deviceInput, setDeviceInput] = useState('');
  const [landingQuery, setLandingQuery] = useState('');
  const [debounced, setDebounced] = useState({
    channelGroup: '',
    device: '',
    landingQ: '',
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced({
        channelGroup: channelGroupInput.trim(),
        device: deviceInput.trim(),
        landingQ: landingQuery.trim(),
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [channelGroupInput, deviceInput, landingQuery]);

  const overviewQuery = useGa4Overview({
    from: filters.from,
    to: filters.to,
    channelGroup: debounced.channelGroup || undefined,
    device: debounced.device || undefined,
    compareTo: filters.compareTo === 'previous' ? 'previous' : 'none',
  });

  const landingQueryRes = useGa4LandingPages({
    from: filters.from,
    to: filters.to,
    q: debounced.landingQ || undefined,
    device: debounced.device || undefined,
    limit: 25,
  });

  const syncMutation = useSyncGa4FullMutation();
  const [syncOpen, setSyncOpen] = useState(false);
  const [propertyId, setPropertyId] = useState('');
  const [syncFrom, setSyncFrom] = useState(filters.from);
  const [syncTo, setSyncTo] = useState(filters.to);

  useEffect(() => {
    setSyncFrom(filters.from);
    setSyncTo(filters.to);
  }, [filters.from, filters.to]);

  const overview = overviewQuery.data;
  const currency = overview?.currency ?? landingQueryRes.data?.pages[0]?.currency ?? 'USD';
  const landingRows = useMemo(
    () => landingQueryRes.data?.pages.flatMap((p) => p.data) ?? [],
    [landingQueryRes.data],
  );

  const handleSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = SyncGa4FullRequestSchema.safeParse({
      propertyId: propertyId.trim() || undefined,
      from: syncFrom,
      to: syncTo,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Invalid GA4 sync dates.');
      return;
    }
    try {
      const res = await syncMutation.mutateAsync(parsed.data);
      toast.success(
        `GA4 sync (${res.source}): ${res.trafficRowsUpserted} traffic rows, ${res.landingPageRowsUpserted} landing pages, ${res.funnelRowsUpserted} funnel steps.`,
      );
      setSyncOpen(false);
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'GA4 sync failed.');
    }
  };

  const channelColumns = useMemo<DataTableColumn<ChannelGroupRow>[]>(
    () => [
      { id: 'channelGroup', header: 'Channel Group', accessorKey: 'channelGroup' },
      {
        id: 'sessions',
        header: 'Sessions',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.sessions),
      },
      {
        id: 'totalUsers',
        header: 'Users',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.totalUsers),
      },
      {
        id: 'engagementRate',
        header: 'Eng. Rate',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.engagementRate),
      },
      {
        id: 'bounceRate',
        header: 'Bounce Rate',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.bounceRate),
      },
      {
        id: 'conversions',
        header: 'GA4 Conv.',
        align: 'right',
        cell: ({ row }) => row.original.conversions.toFixed(1),
      },
      {
        id: 'purchaseRevenueMicros',
        header: 'Revenue',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.purchaseRevenueMicros} currency={currency} compact />
        ),
      },
    ],
    [currency],
  );

  const sourceMediumColumns = useMemo<DataTableColumn<SourceMediumRow>[]>(
    () => [
      {
        id: 'sourceMedium',
        header: 'Source / Medium',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="font-medium text-foreground">
              {row.original.source} / {row.original.medium}
            </div>
            <div className="text-[11px] text-muted-foreground">{row.original.campaign}</div>
          </div>
        ),
      },
      { id: 'channelGroup', header: 'Channel', accessorKey: 'channelGroup' },
      {
        id: 'sessions',
        header: 'Sessions',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.sessions),
      },
      {
        id: 'engagementRate',
        header: 'Eng. Rate',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.engagementRate),
      },
      {
        id: 'avgDuration',
        header: 'Avg Duration',
        align: 'right',
        cell: ({ row }) => fmtDurationSec(row.original.avgSessionDurationSec),
      },
      {
        id: 'conversions',
        header: 'Conv.',
        align: 'right',
        cell: ({ row }) => row.original.conversions.toFixed(1),
      },
      {
        id: 'purchaseRevenueMicros',
        header: 'Revenue',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.purchaseRevenueMicros} currency={currency} compact />
        ),
      },
    ],
    [currency],
  );

  const landingColumns = useMemo<DataTableColumn<Ga4LandingPageRow>[]>(
    () => [
      {
        id: 'landingPage',
        header: 'Landing Page',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="font-mono text-xs font-medium text-foreground">
              {row.original.landingPage}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {row.original.sessionSourceMedium}
            </div>
          </div>
        ),
      },
      {
        id: 'sessions',
        header: 'Sessions',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.sessions),
      },
      {
        id: 'engagementRate',
        header: 'Eng. Rate',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.engagementRate),
      },
      {
        id: 'bounceRate',
        header: 'Bounce',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.bounceRate),
      },
      {
        id: 'avgDuration',
        header: 'Avg Time',
        align: 'right',
        cell: ({ row }) => fmtDurationSec(row.original.avgSessionDurationSec),
      },
      {
        id: 'conversions',
        header: 'Conv.',
        align: 'right',
        cell: ({ row }) => row.original.conversions.toFixed(1),
      },
      {
        id: 'purchaseRevenueMicros',
        header: 'Revenue',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.purchaseRevenueMicros} currency={currency} compact />
        ),
      },
    ],
    [currency],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Filter channel (e.g. Paid Search)"
            value={channelGroupInput}
            onChange={(e) => setChannelGroupInput(e.target.value)}
            className="h-8 w-52 text-xs"
          />
          <Input
            placeholder="Device (desktop, mobile)"
            value={deviceInput}
            onChange={(e) => setDeviceInput(e.target.value)}
            className="h-8 w-44 text-xs"
          />
          {(channelGroupInput || deviceInput) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() => {
                setChannelGroupInput('');
                setDeviceInput('');
              }}
            >
              <FilterX className="h-3.5 w-3.5" />
              Clear
            </Button>
          )}
        </div>

        <Button type="button" size="sm" variant="outline" onClick={() => setSyncOpen(true)}>
          <RefreshCw className="h-3.5 w-3.5" />
          Sync GA4 Data
        </Button>
      </div>

      {overviewQuery.isError ? (
        <ErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      ) : (
        <>
          <KpiGrid columns={4}>
            <KpiCard
              label="Sessions"
              loading={overviewQuery.isLoading && !overview}
              value={overview ? fmtInt(overview.totals.sessions) : '—'}
              deltaPct={overview?.deltaPct?.sessions}
            />
            <KpiCard
              label="User Counts Across Rows"
              loading={overviewQuery.isLoading && !overview}
              value={overview ? fmtInt(overview.totals.totalUsers) : '—'}
              subValue={overview ? `${fmtInt(overview.totals.newUsers)} new users` : undefined}
              deltaPct={overview?.deltaPct?.totalUsers}
            />
            <KpiCard
              label="Engagement Rate"
              loading={overviewQuery.isLoading && !overview}
              value={overview ? fmtPct(overview.totals.engagementRate) : '—'}
              subValue={
                overview ? `${fmtInt(overview.totals.engagedSessions)} engaged` : undefined
              }
              deltaPct={overview?.deltaPct?.engagementRate}
            />
            <KpiCard
              label="Bounce Rate"
              loading={overviewQuery.isLoading && !overview}
              value={overview ? fmtPct(overview.totals.bounceRate) : '—'}
              subValue={
                overview
                  ? `Avg session ${fmtDurationSec(overview.totals.avgSessionDurationSec)}`
                  : undefined
              }
            />
            <KpiCard
              label="GA4 Key Events / Conv."
              loading={overviewQuery.isLoading && !overview}
              value={overview ? overview.totals.conversions.toFixed(1) : '—'}
              deltaPct={overview?.deltaPct?.conversions}
            />
            <KpiCard
              label="GA4 Purchase Revenue"
              loading={overviewQuery.isLoading && !overview}
              value={
                overview ? fmtMoneyCompact(overview.totals.purchaseRevenueMicros, currency) : '—'
              }
              deltaPct={overview?.deltaPct?.purchaseRevenueMicros}
            />
            <KpiCard
              label="Event Count"
              loading={overviewQuery.isLoading && !overview}
              value={overview ? fmtInt(overview.totals.eventCount) : '—'}
            />
            <KpiCard
              label="Top Device Split"
              loading={overviewQuery.isLoading && !overview}
              value={
                overview && overview.byDevice.length > 0
                  ? overview.byDevice
                      .map((d) => `${d.deviceCategory}: ${fmtInt(d.sessions)}`)
                      .slice(0, 2)
                      .join(' · ')
                  : '—'
              }
            />
          </KpiGrid>

          <ChartCard
            title="Daily Sessions & Key Events"
            description="GA4 web traffic and conversion volume across selected date range"
            isLoading={overviewQuery.isLoading && !overview}
            isEmpty={!overview || overview.timeseries.length === 0}
            heightClassName="h-[260px]"
          >
            {overview && (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={overview.timeseries} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={fmtShortDate}
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="sessions"
                    name="Sessions"
                    stroke="#6366f1"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="conversions"
                    name="Key Events"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SectionCard
              title="Traffic by Channel Group"
              description="GA4 default channel grouping performance"
            >
              <DataTable
                columns={channelColumns}
                data={overview?.byChannelGroup ?? []}
                isLoading={overviewQuery.isLoading && !overview}
              />
            </SectionCard>

            <SectionCard
              title="Top Source / Medium / Campaign"
              description="Granular UTM attribution breakdown from GA4"
            >
              <DataTable
                columns={sourceMediumColumns}
                data={overview?.bySourceMedium ?? []}
                isLoading={overviewQuery.isLoading && !overview}
              />
            </SectionCard>
          </div>

          <SectionCard
            title="Landing Page Performance"
            description="Engagement, bounce rate, conversion efficiency, and revenue per storefront URL"
            actions={
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Search landing path..."
                  value={landingQuery}
                  onChange={(e) => setLandingQuery(e.target.value)}
                  className="h-8 w-52 text-xs"
                />
                <Badge variant="outline" className="font-mono text-[11px]">
                  {landingRows.length} loaded
                </Badge>
              </div>
            }
          >
            <DataTable
              columns={landingColumns}
              data={landingRows}
              isLoading={landingQueryRes.isLoading && landingRows.length === 0}
              hasMore={Boolean(landingQueryRes.hasNextPage)}
              isLoadingMore={landingQueryRes.isFetchingNextPage}
              onLoadMore={() => void landingQueryRes.fetchNextPage()}
              emptyTitle="No GA4 landing pages synced"
              emptyDescription="Click Sync GA4 Data to pull traffic acquisition and landing page reports."
            />
          </SectionCard>
        </>
      )}

      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Sync Google Analytics 4</DialogTitle>
            <DialogDescription>
              Fetches GA4 traffic acquisition, landing pages, and checkout funnel metrics into the database.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSync(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ga4-prop-id">GA4 Property ID (optional override)</Label>
              <Input
                id="ga4-prop-id"
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                placeholder="e.g. 334455667 or leave blank"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ga4-from">From</Label>
                <Input
                  id="ga4-from"
                  type="date"
                  value={syncFrom}
                  onChange={(e) => setSyncFrom(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ga4-to">To</Label>
                <Input
                  id="ga4-to"
                  type="date"
                  value={syncTo}
                  onChange={(e) => setSyncTo(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSyncOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={syncMutation.isPending}>
                {syncMutation.isPending ? 'Syncing…' : 'Run GA4 Sync'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
