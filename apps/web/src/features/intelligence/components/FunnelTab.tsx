import {
  SyncGa4FunnelRequestSchema,
  type FunnelSourceBreakdown,
  type FunnelStepName,
} from '@adpilot/shared';
import { ArrowDownRight, FilterX, RefreshCw } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { useGlobalFilters } from '@/core/workspace';
import {
  DataTable,
  EmptyState,
  ErrorState,
  KpiCard,
  KpiGrid,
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
  Skeleton,
} from '@/shared/ui';
import { fmtInt, fmtPct } from '@/shared/utils/format';
import { useFunnel, useSyncFunnelMutation } from '../queries';

const STEP_LABELS: Record<FunnelStepName, string> = {
  VISIT: 'Site Visit',
  VIEW_PRODUCT: 'View Product',
  ADD_TO_CART: 'Add to Cart',
  CHECKOUT: 'Checkout',
  PURCHASE: 'Purchase',
};

export function FunnelTab(): React.ReactElement {
  const { filters } = useGlobalFilters();

  const [sourceInput, setSourceInput] = useState('');
  const [deviceInput, setDeviceInput] = useState('');
  const [landingPageInput, setLandingPageInput] = useState('');
  const [debounced, setDebounced] = useState({
    source: '',
    device: '',
    landingPage: '',
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced({
        source: sourceInput.trim(),
        device: deviceInput.trim(),
        landingPage: landingPageInput.trim(),
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [sourceInput, deviceInput, landingPageInput]);

  const query = useFunnel({
    from: filters.from,
    to: filters.to,
    source: debounced.source || undefined,
    device: debounced.device || undefined,
    landingPage: debounced.landingPage || undefined,
  });

  const syncMutation = useSyncFunnelMutation();

  // Sync modal state
  const [syncOpen, setSyncOpen] = useState(false);
  const [propertyId, setPropertyId] = useState('');
  const [syncFrom, setSyncFrom] = useState(filters.from);
  const [syncTo, setSyncTo] = useState(filters.to);
  const [syncError, setSyncError] = useState<string | null>(null);

  const openSyncModal = () => {
    setSyncFrom(filters.from);
    setSyncTo(filters.to);
    setSyncError(null);
    setSyncOpen(true);
  };

  const handleSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError(null);

    const parsed = SyncGa4FunnelRequestSchema.safeParse({
      propertyId: propertyId.trim() || undefined,
      from: syncFrom,
      to: syncTo,
    });
    if (!parsed.success) {
      setSyncError(parsed.error.issues[0]?.message ?? 'Invalid GA4 sync parameters.');
      return;
    }

    try {
      const res = await syncMutation.mutateAsync(parsed.data);
      toast.success(`Synced ${fmtInt(res.rowsUpserted)} funnel rows (${res.source}).`);
      setSyncOpen(false);
    } catch (err) {
      const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to sync GA4 funnel.';
      setSyncError(msg);
      toast.error(msg);
    }
  };

  const clearFilters = () => {
    setSourceInput('');
    setDeviceInput('');
    setLandingPageInput('');
    setDebounced({ source: '', device: '', landingPage: '' });
  };

  const data = query.data;
  const steps = useMemo(() => data?.steps ?? [], [data]);
  const totalStepEvents = useMemo(
    () => steps.reduce((sum, s) => sum + s.count, 0),
    [steps],
  );
  const stepMap = useMemo(() => {
    const map = new Map<FunnelStepName, number>();
    for (const s of steps) {
      map.set(s.step, s.count);
    }
    return map;
  }, [steps]);

  const sourceColumns = useMemo<DataTableColumn<FunnelSourceBreakdown>[]>(
    () => [
      {
        id: 'source',
        header: 'Traffic Source',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-medium text-foreground">{row.original.source}</span>
            {debounced.source === row.original.source && (
              <Badge variant="info">Active Filter</Badge>
            )}
          </div>
        ),
      },
      {
        id: 'visits',
        header: 'Visits',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{fmtInt(row.original.visits)}</span>
        ),
      },
      {
        id: 'purchases',
        header: 'Purchases',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums font-semibold text-foreground">
            {fmtInt(row.original.purchases)}
          </span>
        ),
      },
      {
        id: 'overallConversionRate',
        header: 'Visit → Purchase CVR',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-primary">
            {fmtPct(row.original.overallConversionRate, 2)}
          </span>
        ),
      },
    ],
    [debounced.source],
  );

  const hasActiveLocalFilter =
    Boolean(sourceInput.trim()) ||
    Boolean(deviceInput.trim()) ||
    Boolean(landingPageInput.trim());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-card/60 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Source (e.g. google, meta)…"
            aria-label="Filter by source"
            value={sourceInput}
            onChange={(e) => setSourceInput(e.target.value)}
            className="h-8 w-[170px] text-xs"
          />
          <Input
            placeholder="Device (desktop, mobile)…"
            aria-label="Filter by device"
            value={deviceInput}
            onChange={(e) => setDeviceInput(e.target.value)}
            className="h-8 w-[160px] text-xs"
          />
          <Input
            placeholder="Landing page path…"
            aria-label="Filter by landing page"
            value={landingPageInput}
            onChange={(e) => setLandingPageInput(e.target.value)}
            className="h-8 w-[200px] text-xs"
          />
          {hasActiveLocalFilter && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={clearFilters}
              className="h-8 text-xs"
            >
              <FilterX className="h-3.5 w-3.5" />
              Clear
            </Button>
          )}
        </div>

        <Button type="button" size="sm" onClick={openSyncModal}>
          <RefreshCw className="h-3.5 w-3.5" />
          Sync GA4
        </Button>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isLoading && !data ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <>
          <KpiGrid className="xl:grid-cols-4">
            <KpiCard
              label="Total Visits"
              value={fmtInt(stepMap.get('VISIT') ?? 0)}
              subValue={`${filters.from} to ${filters.to}`}
            />
            <KpiCard
              label="Product Views"
              value={fmtInt(stepMap.get('VIEW_PRODUCT') ?? 0)}
              subValue="Upper-funnel interest"
            />
            <KpiCard
              label="Checkout Initiated"
              value={fmtInt(stepMap.get('CHECKOUT') ?? 0)}
              subValue={`Add to cart: ${fmtInt(stepMap.get('ADD_TO_CART') ?? 0)}`}
            />
            <KpiCard
              label="Purchases"
              value={fmtInt(stepMap.get('PURCHASE') ?? 0)}
              subValue={`Overall CVR: ${fmtPct(data?.overallConversionRate ?? null, 2)}`}
            />
          </KpiGrid>

          <SectionCard
            title="GA4 On-Site Conversion Funnel"
            description="Step-by-step progression from first landing visit to purchase, computed from GA4 funnel telemetry."
            actions={
              data && (
                <Badge variant="info" className="font-mono text-[11px]">
                  Overall CVR: {fmtPct(data.overallConversionRate, 2)}
                </Badge>
              )
            }
          >
            {totalStepEvents === 0 ? (
              <EmptyState
                title="No funnel data for this window"
                description="Trigger Sync GA4 to ingest GA4 conversion funnel events for the selected dates."
                action={{ label: 'Sync GA4', onClick: openSyncModal }}
              />
            ) : (
              <div className="space-y-3">
                {steps.map((step) => {
                  const pctOfTop =
                    step.conversionRateFromTop !== null
                      ? Math.max(step.count > 0 ? 3 : 0, Math.min(100, step.conversionRateFromTop * 100))
                      : 0;
                  const highDropOff =
                    step.dropOffRateFromPrevious !== null &&
                    step.dropOffRateFromPrevious >= 0.6;

                  return (
                    <div
                      key={step.step}
                      className="rounded-md border border-border bg-muted/20 p-3"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {step.stepOrder}
                          </Badge>
                          <span className="text-sm font-medium text-foreground">
                            {STEP_LABELS[step.step]}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {step.step}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                          <span className="font-mono font-semibold text-foreground">
                            {fmtInt(step.count)} users
                          </span>
                          <Badge variant="secondary">
                            From Top: {fmtPct(step.conversionRateFromTop, 1)}
                          </Badge>
                          {step.conversionRateFromPrevious !== null && (
                            <Badge variant="info">
                              Prev Step: {fmtPct(step.conversionRateFromPrevious, 1)}
                            </Badge>
                          )}
                          {step.dropOffRateFromPrevious !== null && (
                            <Badge variant={highDropOff ? 'warning' : 'outline'}>
                              <ArrowDownRight className="mr-1 h-3 w-3" />
                              Drop-off: {fmtPct(step.dropOffRateFromPrevious, 1)}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-300"
                          style={{ width: `${pctOfTop.toFixed(1)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Conversion Breakdown by Source"
            description="Click any traffic source row to filter the funnel visualization above."
          >
            <DataTable
              columns={sourceColumns}
              data={data?.bySource ?? []}
              isLoading={query.isLoading}
              onRowClick={(row) =>
                setSourceInput((prev) => (prev === row.source ? '' : row.source))
              }
              emptyTitle="No traffic source breakdown"
              emptyDescription="No source-level funnel rows match the current filter combination."
            />
          </SectionCard>
        </>
      )}

      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sync GA4 Conversion Funnel</DialogTitle>
            <DialogDescription>
              Pull funnel events from Google Analytics 4 (or deterministic generator in demo mode) for a date range.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSync} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ga4-from">From Date</Label>
                <Input
                  id="ga4-from"
                  type="date"
                  value={syncFrom}
                  max={syncTo}
                  onChange={(e) => setSyncFrom(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ga4-to">To Date</Label>
                <Input
                  id="ga4-to"
                  type="date"
                  value={syncTo}
                  min={syncFrom}
                  onChange={(e) => setSyncTo(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ga4-prop">GA4 Property ID (optional)</Label>
              <Input
                id="ga4-prop"
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                placeholder="Uses server GA4_PROPERTY_ID if blank"
              />
            </div>

            {syncError && <p className="text-xs text-rose-500">{syncError}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSyncOpen(false)}
                disabled={syncMutation.isPending}
              >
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
