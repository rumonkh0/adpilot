import {
  SyncGscRequestSchema,
  type SeoKeywordItem,
  type SeoOpportunityTag,
} from '@adpilot/shared';
import { FilterX, RefreshCw, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isApiError, useAdAccounts } from '@/core/api';
import { useGlobalFilters, useRightPanel } from '@/core/workspace';
import {
  DataTable,
  ErrorState,
  KpiCard,
  KpiGrid,
  MoneyCell,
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
  Switch,
} from '@/shared/ui';
import { fmtInt, fmtMoney, fmtPct } from '@/shared/utils/format';
import { useSeoKeywords, useSyncSeoMutation } from '../queries';

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'danger' | 'info';

const TAG_META: Record<
  SeoOpportunityTag,
  { label: string; variant: BadgeVariant; hint: string }
> = {
  CANNIBALIZATION_RISK: {
    label: 'Cannibalization Risk',
    variant: 'danger',
    hint: 'Already ranks in top organic positions with active paid keyword spend. Review whether paid bids can be reduced or redirected.',
  },
  ORGANIC_GAP: {
    label: 'Organic Gap',
    variant: 'warning',
    hint: 'High search impressions without top organic rank or paid coverage. Candidate for SEO landing optimization or exact-match paid testing.',
  },
  BALANCED: {
    label: 'Balanced',
    variant: 'success',
    hint: 'Organic visibility and paid search presence are balanced for current search volume.',
  },
  LOW_VOLUME: {
    label: 'Low Volume',
    variant: 'outline',
    hint: 'Fewer than 100 organic impressions in the selected window.',
  },
};

export function SeoTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const { openPanel } = useRightPanel();
  const { data: accounts = [] } = useAdAccounts();
  const googleAccount = accounts.find((a) => a.platform === 'GOOGLE');
  const displayCurrency = googleAccount?.currency ?? accounts[0]?.currency ?? 'USD';

  const [searchInput, setSearchInput] = useState('');
  const [pageInput, setPageInput] = useState('');
  const [paidOverlapOnly, setPaidOverlapOnly] = useState(false);
  const [debounced, setDebounced] = useState({ q: '', page: '' });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced({ q: searchInput.trim(), page: pageInput.trim() });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, pageInput]);

  const query = useSeoKeywords({
    from: filters.from,
    to: filters.to,
    q: debounced.q || undefined,
    page: debounced.page || undefined,
    paidOverlapOnly,
    limit: 50,
  });

  const syncMutation = useSyncSeoMutation();

  // Sync GSC modal state
  const [syncOpen, setSyncOpen] = useState(false);
  const [siteUrl, setSiteUrl] = useState('');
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

    const parsed = SyncGscRequestSchema.safeParse({
      siteUrl: siteUrl.trim() || undefined,
      from: syncFrom,
      to: syncTo,
    });
    if (!parsed.success) {
      setSyncError(parsed.error.issues[0]?.message ?? 'Invalid GSC sync parameters.');
      return;
    }

    try {
      const res = await syncMutation.mutateAsync(parsed.data);
      toast.success(`Synced ${fmtInt(res.rowsUpserted)} SEO keyword rows (${res.source}).`);
      setSyncOpen(false);
    } catch (err) {
      const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to sync GSC data.';
      setSyncError(msg);
      toast.error(msg);
    }
  };

  const summary = query.data?.pages[0]?.summary;
  const rows = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  const inspectKeyword = useCallback(
    (item: SeoKeywordItem) => {
      const meta = TAG_META[item.opportunityTag];
      openPanel({
        title: item.query,
        subtitle: item.page,
        badge: meta.label,
        content: (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={meta.variant}>{meta.label}</Badge>
              <Badge variant={item.isPaidKeyword ? 'info' : 'secondary'}>
                {item.isPaidKeyword ? 'Paid Overlap Active' : 'Organic Only'}
              </Badge>
            </div>

            <p className="rounded-md border border-border bg-muted/20 p-2.5 leading-relaxed text-foreground">
              {meta.hint}
            </p>

            <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-border bg-muted/20 p-3">
              <div>
                <dt className="text-[11px] text-muted-foreground">Organic Clicks</dt>
                <dd className="font-mono font-semibold tabular-nums text-foreground">
                  {fmtInt(item.clicks)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Impressions</dt>
                <dd className="font-mono tabular-nums text-foreground">
                  {fmtInt(item.impressions)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Organic CTR</dt>
                <dd className="font-mono tabular-nums text-foreground">
                  {fmtPct(item.ctr, 2)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Avg Position</dt>
                <dd className="font-mono tabular-nums text-foreground">
                  #{item.avgPosition.toFixed(1)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-muted-foreground">Paid Spend (Period)</dt>
                <dd className="font-mono font-semibold tabular-nums text-foreground">
                  {item.isPaidKeyword
                    ? fmtMoney(item.paidCostMicros, displayCurrency)
                    : 'No active paid spend'}
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Active Paid Campaigns Bidding on Query
              </div>
              {item.paidCampaignNames.length === 0 ? (
                <p className="text-muted-foreground">None</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {item.paidCampaignNames.map((name) => (
                    <Badge key={name} variant="outline">
                      {name}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        ),
      });
    },
    [displayCurrency, openPanel],
  );

  const columns = useMemo<DataTableColumn<SeoKeywordItem>[]>(
    () => [
      {
        id: 'query',
        header: 'Query & Page',
        cell: ({ row }) => (
          <div className="max-w-[260px] space-y-0.5">
            <div className="truncate font-medium text-foreground">{row.original.query}</div>
            <div className="truncate font-mono text-[11px] text-muted-foreground">
              {row.original.page}
            </div>
          </div>
        ),
      },
      {
        id: 'clicks',
        header: 'Clicks',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{fmtInt(row.original.clicks)}</span>
        ),
      },
      {
        id: 'impressions',
        header: 'Impressions',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-muted-foreground">
            {fmtInt(row.original.impressions)}
          </span>
        ),
      },
      {
        id: 'ctr',
        header: 'CTR',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{fmtPct(row.original.ctr, 2)}</span>
        ),
      },
      {
        id: 'avgPosition',
        header: 'Avg Pos',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">#{row.original.avgPosition.toFixed(1)}</span>
        ),
      },
      {
        id: 'opportunityTag',
        header: 'Opportunity',
        cell: ({ row }) => {
          const meta = TAG_META[row.original.opportunityTag];
          return <Badge variant={meta.variant}>{meta.label}</Badge>;
        },
      },
      {
        id: 'paidCampaignNames',
        header: 'Paid Campaigns',
        cell: ({ row }) => {
          const names = row.original.paidCampaignNames;
          if (!row.original.isPaidKeyword || names.length === 0) {
            return <span className="text-xs text-muted-foreground">Organic only</span>;
          }
          return (
            <div className="flex max-w-[220px] flex-wrap items-center gap-1">
              <Badge variant="outline" className="max-w-[160px] truncate text-[11px]">
                {names[0]}
              </Badge>
              {names.length > 1 && (
                <Badge variant="secondary" className="text-[11px]">
                  +{names.length - 1}
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: 'paidCostMicros',
        header: 'Paid Spend',
        align: 'right',
        cell: ({ row }) =>
          row.original.isPaidKeyword ? (
            <MoneyCell micros={row.original.paidCostMicros} currency={displayCurrency} />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
    ],
    [displayCurrency],
  );

  const hasLocalFilter =
    Boolean(searchInput.trim()) || Boolean(pageInput.trim()) || paidOverlapOnly;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-card/60 p-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search organic queries…"
              aria-label="Search organic queries"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-8 w-[210px] pl-8 text-xs"
            />
          </div>
          <Input
            placeholder="Page URL contains…"
            aria-label="Filter by landing page"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            className="h-8 w-[190px] text-xs"
          />
          <label className="flex cursor-pointer items-center gap-2 px-1 text-xs text-muted-foreground">
            <Switch checked={paidOverlapOnly} onCheckedChange={setPaidOverlapOnly} />
            <span>Paid overlap only</span>
          </label>
          {hasLocalFilter && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearchInput('');
                setPageInput('');
                setPaidOverlapOnly(false);
                setDebounced({ q: '', page: '' });
              }}
              className="h-8 text-xs"
            >
              <FilterX className="h-3.5 w-3.5" />
              Reset
            </Button>
          )}
        </div>

        <Button type="button" size="sm" onClick={openSyncModal}>
          <RefreshCw className="h-3.5 w-3.5" />
          Sync GSC
        </Button>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          {query.isLoading && !summary ? (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : (
            summary && (
              <KpiGrid className="md:grid-cols-3 xl:grid-cols-6">
                <KpiCard label="Organic Clicks" value={fmtInt(summary.totalClicks)} />
                <KpiCard label="Impressions" value={fmtInt(summary.totalImpressions)} />
                <KpiCard label="Avg CTR" value={fmtPct(summary.avgCtr, 2)} />
                <KpiCard
                  label="Avg Position"
                  value={summary.avgPosition !== null ? `#${summary.avgPosition.toFixed(1)}` : '—'}
                />
                <KpiCard
                  label="Paid Overlap Queries"
                  value={fmtInt(summary.paidOverlapQueries)}
                />
                <KpiCard
                  label="Organic Gap Queries"
                  value={fmtInt(summary.organicGapQueries)}
                />
              </KpiGrid>
            )
          )}

          <DataTable
            columns={columns}
            data={rows}
            isLoading={query.isLoading}
            onRowClick={inspectKeyword}
            hasMore={Boolean(query.hasNextPage)}
            onLoadMore={() => void query.fetchNextPage()}
            isLoadingMore={query.isFetchingNextPage}
            emptyTitle="No Search Console keyword data"
            emptyDescription="Run Sync GSC or widen filters to analyze organic queries alongside active paid keywords."
          />
        </>
      )}

      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sync Google Search Console</DialogTitle>
            <DialogDescription>
              Import organic query clicks, impressions, and ranking positions for the selected period.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSync} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="gsc-from">From Date</Label>
                <Input
                  id="gsc-from"
                  type="date"
                  value={syncFrom}
                  max={syncTo}
                  onChange={(e) => setSyncFrom(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gsc-to">To Date</Label>
                <Input
                  id="gsc-to"
                  type="date"
                  value={syncTo}
                  min={syncFrom}
                  onChange={(e) => setSyncTo(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gsc-site">GSC Site URL (optional)</Label>
              <Input
                id="gsc-site"
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="Uses server GSC_SITE_URL if blank"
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
                {syncMutation.isPending ? 'Syncing…' : 'Run GSC Sync'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
