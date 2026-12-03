import {
  AuditOutcomeSchema,
  type AuditLogItem,
  type AuditOutcomeType,
} from '@adpilot/shared';
import { RotateCcw } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useRightPanel } from '@/core/workspace';
import {
  DataTable,
  ErrorState,
  PageShell,
  PlatformBadge,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import { AuditEntryInspectorContent } from './EntityAuditHistory';
import { useAuditLog } from './queries';

const OUTCOMES = AuditOutcomeSchema.options;

export function AuditLogView(): React.ReactElement {
  const { openPanel, closePanel } = useRightPanel();
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [outcome, setOutcome] = useState<AuditOutcomeType | 'ALL'>('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const query = useAuditLog({
    actor: actor.trim() || undefined,
    action: action.trim() || undefined,
    entityType: entityType.trim() || undefined,
    outcome: outcome === 'ALL' ? undefined : outcome,
    from: from || undefined,
    to: to || undefined,
  });

  const rows = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  const resetFilters = () => {
    setActor('');
    setAction('');
    setEntityType('');
    setOutcome('ALL');
    setFrom('');
    setTo('');
  };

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
        header: 'Occurred',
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
        id: 'target',
        header: 'Target Entity',
        cell: ({ row }) => (
          <div className="space-y-0.5 text-xs">
            <div className="flex items-center gap-1.5">
              {row.original.platform && <PlatformBadge platform={row.original.platform} />}
              <span className="font-mono text-[11px] font-medium text-foreground">
                {row.original.entityType}
              </span>
            </div>
            {row.original.entityId && (
              <div className="max-w-[160px] truncate font-mono text-[11px] text-muted-foreground">
                {row.original.entityId}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'mode',
        header: 'Mode',
        cell: ({ row }) => (
          <Badge variant="secondary" className="font-mono text-[11px]">
            {row.original.mode}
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
        header: 'Reason',
        cell: ({ row }) => (
          <span className="block max-w-[260px] truncate text-xs text-muted-foreground">
            {row.original.reason ?? '—'}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <PageShell
      title="Audit Log Explorer"
      description="Immutable write, approval, and guardrail evaluation log. Click any row to inspect diffs and request IDs."
      showFilters={false}
    >
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/60 p-2.5">
        <Input
          placeholder="Filter actor…"
          aria-label="Filter by actor"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          className="h-8 w-[150px] text-xs"
        />
        <Input
          placeholder="Action (e.g. UPDATE_BUDGET)…"
          aria-label="Filter by action"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="h-8 w-[190px] text-xs"
        />
        <Input
          placeholder="Entity type (e.g. CAMPAIGN)…"
          aria-label="Filter by entity type"
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="h-8 w-[180px] text-xs"
        />
        <Select
          value={outcome}
          onValueChange={(v) => setOutcome(v as AuditOutcomeType | 'ALL')}
        >
          <SelectTrigger className="h-8 w-[140px] text-xs">
            <SelectValue placeholder="Outcome" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All outcomes</SelectItem>
            {OUTCOMES.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          aria-label="Audit from date"
          value={from}
          max={to || undefined}
          onChange={(e) => setFrom(e.target.value)}
          className="h-8 w-[135px] text-xs tabular-nums"
        />
        <Input
          type="date"
          aria-label="Audit to date"
          value={to}
          min={from || undefined}
          onChange={(e) => setTo(e.target.value)}
          className="h-8 w-[135px] text-xs tabular-nums"
        />
        <Button type="button" size="sm" variant="ghost" onClick={resetFilters} className="h-8 text-xs">
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          isLoading={query.isLoading}
          onRowClick={inspectEntry}
          hasMore={Boolean(query.hasNextPage)}
          onLoadMore={() => void query.fetchNextPage()}
          isLoadingMore={query.isFetchingNextPage}
          emptyTitle="No matching audit entries"
          emptyDescription="Adjust filters or perform an audited campaign or guardrail action."
        />
      )}
    </PageShell>
  );
}
