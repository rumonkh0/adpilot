import type { Platform, SearchTermsResponse } from '@adpilot/shared';
import { AlertCircle } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useGlobalFilters } from '@/core/workspace';
import {
  DataTable,
  ErrorState,
  MoneyCell,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge, Switch } from '@/shared/ui';
import { fmtDecimal, fmtInt, fmtMoney, fmtPctDirect } from '@/shared/utils/format';
import { useSearchTerms } from '../queries';

type SearchTermRow = SearchTermsResponse['data'][number];

export function SearchTermsTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [wasteOnly, setWasteOnly] = useState(false);
  const [search, setSearch] = useState('');

  const query = useSearchTerms(platform, filters, wasteOnly, search.trim() || undefined);
  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const summary = query.data?.pages[0]?.summary;

  const columns = useMemo<DataTableColumn<SearchTermRow>[]>(
    () => [
      {
        id: 'term',
        header: 'Search Term',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="font-medium text-foreground">{row.original.term}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.matchType}
            </div>
          </div>
        ),
      },
      {
        id: 'costMicros',
        header: 'Spend',
        align: 'right',
        cell: ({ row }) => <MoneyCell micros={row.original.costMicros} currency="USD" />,
      },
      {
        id: 'impressions',
        header: 'Impr.',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.impressions),
      },
      {
        id: 'clicks',
        header: 'Clicks',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.clicks),
      },
      {
        id: 'conversions',
        header: 'Conv.',
        align: 'right',
        cell: ({ row }) => fmtDecimal(row.original.conversions),
      },
      {
        id: 'waste',
        header: 'Waste / Suggestion',
        cell: ({ row }) =>
          row.original.isWaste ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="danger">Wasted Spend</Badge>
              {row.original.suggestedNegative && (
                <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  - [{row.original.suggestedNegative.matchType}] &quot;
                  {row.original.suggestedNegative.text}&quot;
                </span>
              )}
            </div>
          ) : (
            <Badge variant="outline">Converting / Healthy</Badge>
          ),
      },
    ],
    [],
  );

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-4">
      {summary && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-500" />
            <span>
              Identified{' '}
              <strong className="font-semibold tabular-nums text-foreground">
                {fmtMoney(summary.wastedCostMicros, 'USD')}
              </strong>{' '}
              in non-converting search term waste (
              <strong className="tabular-nums">{fmtPctDirect(summary.wasteSharePct)}</strong> of
              search spend).
            </span>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Bulk negative keyword actions unlock in Phase 2
          </span>
        </div>
      )}

      <DataTable
        columns={columns}
        data={rows}
        isLoading={query.isLoading && rows.length === 0}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter search terms…"
        hasMore={Boolean(query.hasNextPage)}
        onLoadMore={() => void query.fetchNextPage()}
        isLoadingMore={query.isFetchingNextPage}
        toolbarExtra={
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs">
            <Switch checked={wasteOnly} onCheckedChange={setWasteOnly} />
            <span>Waste only</span>
          </label>
        }
      />
    </div>
  );
}
