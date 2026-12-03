import type { AuditLogItem } from '@adpilot/shared';
import { Check, Copy, ExternalLink } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useRightPanel } from '@/core/workspace';
import {
  DataTable,
  ErrorState,
  PlatformBadge,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge, Button } from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import { DiffView } from '@/shared/writes';
import { useAuditLog } from './queries';

export function AuditEntryInspectorContent({
  item,
  onNavigate,
}: {
  item: AuditLogItem;
  onNavigate?: () => void;
}): React.ReactElement {
  const [copied, setCopied] = useState(false);

  const handleCopyRequestId = async () => {
    if (typeof navigator === 'undefined') return;
    await navigator.clipboard.writeText(item.requestId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={item.outcome} />
        {item.platform && <PlatformBadge platform={item.platform} />}
        <Badge variant="outline">{item.mode}</Badge>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-border bg-muted/20 p-3">
        <div>
          <dt className="text-[11px] text-muted-foreground">Action</dt>
          <dd className="font-mono font-medium text-foreground">{item.action}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Actor</dt>
          <dd className="font-medium text-foreground">{item.actor}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Entity Type</dt>
          <dd className="font-mono text-foreground">{item.entityType}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Entity ID</dt>
          <dd className="truncate font-mono text-[11px] text-foreground">
            {item.entityId ?? '—'}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] text-muted-foreground">Occurred At</dt>
          <dd className="text-foreground">{fmtDateTime(item.occurredAt)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] text-muted-foreground">Request ID</dt>
          <dd className="mt-0.5 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[11px] text-foreground">
              {item.requestId}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px]"
              onClick={() => void handleCopyRequestId()}
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </Button>
          </dd>
        </div>
      </dl>

      {item.reason && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Reason / Message
          </div>
          <p className="rounded-md border border-border bg-muted/20 p-2.5 leading-relaxed text-foreground">
            {item.reason}
          </p>
        </div>
      )}

      {(item.before !== null || item.after !== null) && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            State Diff (Before → After)
          </div>
          <DiffView beforeJson={item.before} afterJson={item.after} />
        </div>
      )}

      {item.draftId && (
        <Button asChild size="sm" variant="outline" className="w-full" onClick={onNavigate}>
          <Link to={`/approvals/drafts/${item.draftId}`}>
            Open Linked Draft
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </Button>
      )}
    </div>
  );
}

export function EntityAuditHistory({
  entityId,
  entityType,
  limit = 20,
}: {
  entityId: string;
  entityType?: string;
  limit?: number;
}): React.ReactElement {
  const { openPanel, closePanel } = useRightPanel();
  const query = useAuditLog({ entityId, entityType, limit });

  const entries = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  const inspectEntry = (item: AuditLogItem) => {
    openPanel({
      title: `Audit · ${item.action}`,
      subtitle: `${item.actor} · ${fmtDateTime(item.occurredAt)}`,
      badge: item.outcome,
      content: <AuditEntryInspectorContent item={item} onNavigate={closePanel} />,
    });
  };

  const columns = useMemo<DataTableColumn<AuditLogItem>[]>(
    () => [
      {
        id: 'occurredAt',
        header: 'When',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDateTime(row.original.occurredAt)}
          </span>
        ),
      },
      {
        id: 'actor',
        header: 'Actor',
        cell: ({ row }) => (
          <span className="font-medium text-foreground">{row.original.actor}</span>
        ),
      },
      {
        id: 'action',
        header: 'Action',
        cell: ({ row }) => (
          <Badge variant="outline" className="font-mono text-[11px]">
            {row.original.action}
          </Badge>
        ),
      },
      {
        id: 'outcome',
        header: 'Outcome',
        cell: ({ row }) => <StatusBadge status={row.original.outcome} />,
      },
      {
        id: 'reason',
        header: 'Reason / Diff',
        cell: ({ row }) => (
          <span className="block max-w-[320px] truncate text-xs text-muted-foreground">
            {row.original.reason ?? 'Click row to inspect diff'}
          </span>
        ),
      },
    ],
    [],
  );

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <DataTable
      columns={columns}
      data={entries}
      isLoading={query.isLoading}
      onRowClick={inspectEntry}
      hasMore={Boolean(query.hasNextPage)}
      onLoadMore={() => void query.fetchNextPage()}
      isLoadingMore={query.isFetchingNextPage}
      emptyTitle="No audit entries yet"
      emptyDescription="Write operations and guardrail decisions for this entity will appear here."
    />
  );
}
