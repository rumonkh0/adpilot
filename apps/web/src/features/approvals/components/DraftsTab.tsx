import type { DraftKind, DraftStatus, DraftSummary } from '@adpilot/shared';
import { ArrowRight } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useGlobalFilters } from '@/core/workspace';
import {
  DataTable,
  ErrorState,
  PlatformBadge,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import { DraftStatusSchema, getPartialMetaCampaignId } from '../model';
import { useDraftsList } from '../queries';

const DRAFT_STATUSES = DraftStatusSchema.options;

export function DraftsTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<DraftStatus | 'ALL'>('ALL');
  const [kindFilter, setKindFilter] = useState<DraftKind | 'ALL'>('ALL');

  const query = useDraftsList({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    kind: kindFilter === 'ALL' ? undefined : kindFilter,
    accountId: filters.accountId,
  });

  const rows = useMemo(() => {
    const all = query.data?.pages.flatMap((p) => p.data) ?? [];
    if (!filters.platform) return all;
    return all.filter((d) => d.platform === filters.platform);
  }, [query.data, filters.platform]);

  const columns = useMemo<DataTableColumn<DraftSummary>[]>(
    () => [
      {
        id: 'kind',
        header: 'Draft',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <PlatformBadge platform={row.original.platform} />
              <span className="font-medium text-foreground">
                {row.original.kind.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="font-mono text-[11px] text-muted-foreground">
              id: {row.original.id.slice(0, 8)} · v{row.original.version}
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Pipeline Status',
        cell: ({ row }) => getPartialMetaCampaignId(row.original)
          ? <StatusBadge status="PARTIAL" label="Partial publish" />
          : <StatusBadge status={row.original.status} />,
      },
      {
        id: 'createdBy',
        header: 'Author',
        cell: ({ row }) => (
          <div className="text-xs">
            <div className="text-foreground">{row.original.createdBy}</div>
            {row.original.approvedBy && (
              <div className="text-[11px] text-emerald-500">
                Approved by {row.original.approvedBy}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'externalRef',
        header: 'Platform Ref',
        cell: ({ row }) =>
          row.original.externalRef ? (
            <span className="font-mono text-xs text-foreground">
              {row.original.externalRef}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
      {
        id: 'updatedAt',
        header: 'Updated',
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            {fmtDateTime(row.original.updatedAt)}
          </span>
        ),
      },
      {
        id: 'action',
        header: '',
        align: 'right',
        cell: ({ row }) => (
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <Link to={`/approvals/drafts/${row.original.id}`}>
              Review
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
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
      <DataTable
        columns={columns}
        data={rows}
        isLoading={query.isLoading && rows.length === 0}
        emptyTitle="No drafts in queue"
        emptyDescription="Create a new campaign draft in Ad Builder or convert an AI recommendation."
        onRowClick={(row) => navigate(`/approvals/drafts/${row.id}`)}
        hasMore={Boolean(query.hasNextPage)}
        onLoadMore={() => void query.fetchNextPage()}
        isLoadingMore={query.isFetchingNextPage}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as DraftStatus | 'ALL')}
            >
              <SelectTrigger className="h-8 w-[165px] text-xs">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {DRAFT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={kindFilter}
              onValueChange={(v) => setKindFilter(v as DraftKind | 'ALL')}
            >
              <SelectTrigger className="h-8 w-[165px] text-xs">
                <SelectValue placeholder="All kinds" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All draft kinds</SelectItem>
                <SelectItem value="CAMPAIGN">Campaign</SelectItem>
                <SelectItem value="AD_GROUP">Ad Group / Set</SelectItem>
                <SelectItem value="AD">Ad</SelectItem>
                <SelectItem value="BUDGET_CHANGE">Budget Change</SelectItem>
                <SelectItem value="STATUS_CHANGE">Status Change</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      />
    </div>
  );
}
