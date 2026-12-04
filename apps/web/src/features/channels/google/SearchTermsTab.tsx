import type { Platform, SearchTermsResponse } from '@adpilot/shared';
import { AlertCircle, Ban } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useGlobalFilters } from '@/core/workspace';
import { useAddNegativeKeywordsMutation } from '@/features/campaigns';
import {
  DataTable,
  ErrorState,
  MoneyCell,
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
  Switch,
} from '@/shared/ui';
import {
  fmtDecimal,
  fmtInt,
  fmtMoney,
  fmtPct,
  fmtPctDirect,
  fmtRoas,
} from '@/shared/utils/format';
import { ConfirmWriteDialog } from '@/shared/writes';
import { useSearchTerms } from '../queries';

type SearchTermRow = SearchTermsResponse['data'][number];
type MatchType = 'EXACT' | 'PHRASE' | 'BROAD';

function rowKey(row: SearchTermRow): string {
  return `${row.campaignId}::${row.term}`;
}

export function SearchTermsTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [wasteOnly, setWasteOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkMatchType, setBulkMatchType] = useState<MatchType | 'SUGGESTED'>('SUGGESTED');
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);

  const query = useSearchTerms(platform, filters, wasteOnly, search.trim() || undefined);
  const addNegativesMutation = useAddNegativeKeywordsMutation();

  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const summary = query.data?.pages[0]?.summary;
  const currency = query.data?.pages[0]?.currency ?? 'USD';

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.has(rowKey(r))),
    [rows, selectedIds],
  );

  const groupedByCampaign = useMemo(() => {
    const map = new Map<string, Array<{ text: string; matchType: MatchType }>>();
    for (const row of selectedRows) {
      const list = map.get(row.campaignId) ?? [];
      const text =
        bulkMatchType === 'SUGGESTED' && row.suggestedNegative
          ? row.suggestedNegative.text
          : row.term;
      const matchType =
        bulkMatchType === 'SUGGESTED'
          ? (row.suggestedNegative?.matchType ?? 'PHRASE')
          : bulkMatchType;
      if (!list.some((item) => item.text === text && item.matchType === matchType)) {
        list.push({ text, matchType });
      }
      map.set(row.campaignId, list);
    }
    return map;
  }, [selectedRows, bulkMatchType]);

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
        cell: ({ row }) => <MoneyCell micros={row.original.costMicros} currency={currency} />,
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
        id: 'ctr',
        header: 'CTR',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.ctr),
      },
      {
        id: 'cpcMicros',
        header: 'CPC',
        align: 'right',
        cell: ({ row }) => <MoneyCell micros={row.original.cpcMicros} currency={currency} />,
      },
      {
        id: 'cpmMicros',
        header: 'CPM',
        align: 'right',
        cell: ({ row }) => <MoneyCell micros={row.original.cpmMicros} currency={currency} />,
      },
      {
        id: 'conversions',
        header: 'Conv.',
        align: 'right',
        cell: ({ row }) => fmtDecimal(row.original.conversions),
      },
      {
        id: 'conversionValueMicros',
        header: 'Conv. Val',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.conversionValueMicros} currency={currency} compact />
        ),
      },
      {
        id: 'roas',
        header: 'ROAS',
        align: 'right',
        cell: ({ row }) => <span className="font-semibold">{fmtRoas(row.original.roas)}</span>,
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
    [currency],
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
                {fmtMoney(summary.wastedCostMicros, currency)}
              </strong>{' '}
              in non-converting search term waste (
              <strong className="tabular-nums">{fmtPctDirect(summary.wasteSharePct)}</strong> of
              search spend).
            </span>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Select rows below to exclude via negative keywords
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
        enableRowSelection
        getRowId={(r) => rowKey(r)}
        selectedRowIds={selectedIds}
        onSelectionChange={setSelectedIds}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs">
              <Switch checked={wasteOnly} onCheckedChange={setWasteOnly} />
              <span>Waste only</span>
            </label>

            {selectedRows.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="h-8 text-xs"
                onClick={() => setBulkDialogOpen(true)}
              >
                <Ban className="h-3.5 w-3.5" />
                Add {selectedRows.length} as Negative
              </Button>
            )}
          </div>
        }
      />

      <ConfirmWriteDialog
        open={bulkDialogOpen}
        onOpenChange={setBulkDialogOpen}
        title="Add Selected Search Terms as Negative Keywords"
        description={`Excludes selected terms across ${groupedByCampaign.size} campaign(s) with source=search_term_report.`}
        requireReason={false}
        diffRows={[
          {
            label: 'Selected Terms',
            before: 'Active matching',
            after: `${selectedRows.length} excluded`,
          },
          {
            label: 'Target Campaigns',
            before: '—',
            after: `${groupedByCampaign.size} campaign(s)`,
          },
        ]}
        confirmLabel="Add Negative Keywords"
        confirmVariant="destructive"
        successToastMessage={`Added negative keywords to ${groupedByCampaign.size} campaign(s).`}
        onConfirm={async () => {
          for (const [campaignId, keywords] of groupedByCampaign.entries()) {
            await addNegativesMutation.mutateAsync({
              campaignId,
              body: { keywords, source: 'search_term_report' },
            });
          }
          setSelectedIds(new Set());
        }}
      >
        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">Match Type Strategy</div>
          <Select
            value={bulkMatchType}
            onValueChange={(v) => setBulkMatchType(v as MatchType | 'SUGGESTED')}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="SUGGESTED">Use Suggested Negative (fallback PHRASE)</SelectItem>
              <SelectItem value="PHRASE">Force PHRASE match on full term</SelectItem>
              <SelectItem value="EXACT">Force EXACT match on full term</SelectItem>
              <SelectItem value="BROAD">Force BROAD match on full term</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </ConfirmWriteDialog>
    </div>
  );
}
