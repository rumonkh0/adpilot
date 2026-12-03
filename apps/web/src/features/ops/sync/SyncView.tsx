import {
  RunSyncRequestSchema,
  SyncJobSchema,
  SyncStatusSchema,
  type ConnectionItem,
  type SyncCursorItem,
  type SyncJobType,
  type SyncRunItem,
  type SyncStatusType,
} from '@adpilot/shared';
import { Play, RefreshCw } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { useRightPanel } from '@/core/workspace';
import {
  DataTable,
  ErrorState,
  PageShell,
  PlatformBadge,
  SectionCard,
  StatusBadge,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtDate, fmtDateTime, fmtInt } from '@/shared/utils/format';
import { useConnectionsList } from '../connections/queries';
import { useRunSyncMutation, useSyncCursors, useSyncRuns } from './queries';

const ALL_JOBS = SyncJobSchema.options;
const ALL_STATUSES = SyncStatusSchema.options;

function formatDurationMs(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function SyncView(): React.ReactElement {
  const { openPanel } = useRightPanel();
  const connectionsQuery = useConnectionsList();
  const connections = useMemo(
    () => connectionsQuery.data?.data ?? [],
    [connectionsQuery.data],
  );
  const connectionsById = useMemo(() => {
    const map = new Map<string, ConnectionItem>();
    for (const c of connections) {
      map.set(c.id, c);
    }
    return map;
  }, [connections]);

  const [connectionFilter, setConnectionFilter] = useState<string>('ALL');
  const [jobFilter, setJobFilter] = useState<SyncJobType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<SyncStatusType | 'ALL'>('ALL');

  const activeConnectionId = connectionFilter === 'ALL' ? undefined : connectionFilter;

  const runsQuery = useSyncRuns({
    connectionId: activeConnectionId,
    job: jobFilter === 'ALL' ? undefined : jobFilter,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
  });
  const cursorsQuery = useSyncCursors(activeConnectionId);
  const runSyncMutation = useRunSyncMutation();

  const runs = useMemo(
    () => runsQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [runsQuery.data],
  );
  const hasRunningJobs = useMemo(
    () => runs.some((r) => r.status === 'RUNNING'),
    [runs],
  );
  const cursors = cursorsQuery.data?.data ?? [];

  // Run Sync modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedConnId, setSelectedConnId] = useState('');
  const [selectedJobs, setSelectedJobs] = useState<SyncJobType[]>([...ALL_JOBS]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openRunDialog = () => {
    setSelectedConnId(
      activeConnectionId ?? connections[0]?.id ?? '',
    );
    setSelectedJobs([...ALL_JOBS]);
    setFromDate('');
    setToDate('');
    setFormError(null);
    setDialogOpen(true);
  };

  const toggleJob = (job: SyncJobType) => {
    setSelectedJobs((prev) =>
      prev.includes(job) ? prev.filter((item) => item !== job) : [...prev, job],
    );
  };

  const handleRunSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (selectedJobs.length === 0) {
      setFormError('Select at least one sync job.');
      return;
    }

    const parsed = RunSyncRequestSchema.safeParse({
      connectionId: selectedConnId,
      jobs: selectedJobs,
      from: fromDate || undefined,
      to: toDate || undefined,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid sync parameters.');
      return;
    }

    try {
      const res = await runSyncMutation.mutateAsync(parsed.data);
      toast.success(`Triggered ${res.runIds.length} sync job run(s).`);
      setDialogOpen(false);
    } catch (err) {
      const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to trigger sync.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  const inspectRun = (run: SyncRunItem) => {
    const conn = connectionsById.get(run.connectionId);
    openPanel({
      title: `Sync Run · ${run.job}`,
      subtitle: `Started ${fmtDateTime(run.startedAt)}`,
      badge: run.status,
      content: (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={run.status} />
            <PlatformBadge platform={run.platform} />
            <Badge variant="outline">{run.job}</Badge>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-border bg-muted/20 p-3">
            <div>
              <dt className="text-[11px] text-muted-foreground">Connection</dt>
              <dd className="font-medium text-foreground">
                {conn?.label ?? run.connectionId.slice(0, 8)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Run ID</dt>
              <dd className="font-mono text-[11px] text-foreground">{run.id}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Date Window</dt>
              <dd className="tabular-nums text-foreground">
                {run.dateFrom && run.dateTo ? `${run.dateFrom} to ${run.dateTo}` : 'Default window'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Rows Upserted</dt>
              <dd className="font-mono tabular-nums text-foreground">
                {fmtInt(run.rowsUpserted)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Attempts</dt>
              <dd className="tabular-nums text-foreground">{fmtInt(run.attempts)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Duration</dt>
              <dd className="tabular-nums text-foreground">{formatDurationMs(run.durationMs)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[11px] text-muted-foreground">Finished At</dt>
              <dd className="text-foreground">
                {run.finishedAt ? fmtDateTime(run.finishedAt) : 'Still running'}
              </dd>
            </div>
          </dl>

          {run.error ? (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-500">
                Failure / Partial Diagnostic
              </div>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-rose-500/30 bg-rose-500/5 p-2.5 font-mono text-[11px] text-foreground">
                {run.error}
              </pre>
            </div>
          ) : (
            <p className="text-muted-foreground">No errors reported for this sync run.</p>
          )}
        </div>
      ),
    });
  };

  const runColumns = useMemo<DataTableColumn<SyncRunItem>[]>(
    () => [
      {
        id: 'startedAt',
        header: 'Started',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDateTime(row.original.startedAt)}
          </span>
        ),
      },
      {
        id: 'connection',
        header: 'Connection',
        cell: ({ row }) => {
          const conn = connectionsById.get(row.original.connectionId);
          return (
            <div className="flex items-center gap-2">
              <PlatformBadge platform={row.original.platform} />
              <span className="font-medium text-foreground">
                {conn?.label ?? `${row.original.connectionId.slice(0, 8)}…`}
              </span>
            </div>
          );
        },
      },
      {
        id: 'job',
        header: 'Job',
        cell: ({ row }) => (
          <Badge variant="outline" className="font-mono text-[11px]">
            {row.original.job}
          </Badge>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <StatusBadge status={row.original.status} />
            {row.original.error && (
              <span className="text-[11px] text-rose-500 underline-offset-2 hover:underline">
                View error
              </span>
            )}
          </div>
        ),
      },
      {
        id: 'window',
        header: 'Window',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground">
            {row.original.dateFrom && row.original.dateTo
              ? `${row.original.dateFrom} → ${row.original.dateTo}`
              : 'Incremental'}
          </span>
        ),
      },
      {
        id: 'rowsUpserted',
        header: 'Rows',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{fmtInt(row.original.rowsUpserted)}</span>
        ),
      },
      {
        id: 'attempts',
        header: 'Attempts',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-muted-foreground">
            {fmtInt(row.original.attempts)}
          </span>
        ),
      },
      {
        id: 'durationMs',
        header: 'Duration',
        align: 'right',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">
            {formatDurationMs(row.original.durationMs)}
          </span>
        ),
      },
    ],
    [connectionsById],
  );

  const cursorColumns = useMemo<DataTableColumn<SyncCursorItem>[]>(
    () => [
      {
        id: 'connection',
        header: 'Connection',
        cell: ({ row }) => {
          const conn = connectionsById.get(row.original.connectionId);
          return (
            <div className="flex items-center gap-2">
              {conn && <PlatformBadge platform={conn.platform} />}
              <span className="font-medium text-foreground">
                {conn?.label ?? row.original.connectionId}
              </span>
            </div>
          );
        },
      },
      {
        id: 'job',
        header: 'Job',
        cell: ({ row }) => (
          <Badge variant="outline" className="font-mono text-[11px]">
            {row.original.job}
          </Badge>
        ),
      },
      {
        id: 'lastSuccessfulDate',
        header: 'Last Successful Date',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {fmtDate(row.original.lastSuccessfulDate)}
          </span>
        ),
      },
      {
        id: 'updatedAt',
        header: 'Updated',
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {fmtDateTime(row.original.updatedAt)}
          </span>
        ),
      },
    ],
    [connectionsById],
  );

  return (
    <PageShell
      title="Sync Engine & Jobs"
      description="Trigger manual data syncs, monitor running jobs, inspect errors, and track ingestion watermarks."
      showFilters={false}
      actions={
        <div className="flex items-center gap-2">
          {hasRunningJobs && (
            <Badge variant="info" className="gap-1.5">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Polling 3s
            </Badge>
          )}
          <Button type="button" size="sm" onClick={openRunDialog}>
            <Play className="h-3.5 w-3.5" />
            Run Sync
          </Button>
        </div>
      }
    >
      <SectionCard
        title="Sync Runs"
        description="Click any run row to inspect execution telemetry and failure diagnostics."
      >
        {runsQuery.isError ? (
          <ErrorState error={runsQuery.error} onRetry={() => void runsQuery.refetch()} />
        ) : (
          <DataTable
            columns={runColumns}
            data={runs}
            isLoading={runsQuery.isLoading}
            onRowClick={inspectRun}
            hasMore={Boolean(runsQuery.hasNextPage)}
            onLoadMore={() => void runsQuery.fetchNextPage()}
            isLoadingMore={runsQuery.isFetchingNextPage}
            emptyTitle="No sync runs yet"
            emptyDescription="Trigger a manual sync job to ingest account structure and metrics."
            toolbarExtra={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={connectionFilter} onValueChange={setConnectionFilter}>
                  <SelectTrigger className="h-8 w-[190px] text-xs">
                    <SelectValue placeholder="Connection" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All connections</SelectItem>
                    {connections.map((conn) => (
                      <SelectItem key={conn.id} value={conn.id}>
                        {conn.label} ({conn.platform})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={jobFilter}
                  onValueChange={(v) => setJobFilter(v as SyncJobType | 'ALL')}
                >
                  <SelectTrigger className="h-8 w-[165px] text-xs">
                    <SelectValue placeholder="Job" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All jobs</SelectItem>
                    {ALL_JOBS.map((job) => (
                      <SelectItem key={job} value={job}>
                        {job}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as SyncStatusType | 'ALL')}
                >
                  <SelectTrigger className="h-8 w-[140px] text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All statuses</SelectItem>
                    {ALL_STATUSES.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            }
          />
        )}
      </SectionCard>

      <SectionCard
        title="Sync Cursors (Watermarks)"
        description="Latest successful ingestion dates recorded per connection and job type."
      >
        {cursorsQuery.isError ? (
          <ErrorState error={cursorsQuery.error} onRetry={() => void cursorsQuery.refetch()} />
        ) : (
          <DataTable
            columns={cursorColumns}
            data={cursors}
            isLoading={cursorsQuery.isLoading}
            emptyTitle="No sync watermarks"
            emptyDescription="Cursors appear after at least one sync job completes successfully."
          />
        )}
      </SectionCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Run Manual Sync</DialogTitle>
            <DialogDescription>
              Select a connection, job types, and an optional date window to ingest data into Postgres.
            </DialogDescription>
          </DialogHeader>

          {connections.length === 0 ? (
            <div className="space-y-3 py-2 text-xs text-muted-foreground">
              <p>No connections are configured yet. Create a platform connection first.</p>
              <Button asChild size="sm" variant="outline">
                <Link to="/ops/connections">Go to Connections</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleRunSync} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="sync-conn">Connection</Label>
                <Select value={selectedConnId} onValueChange={setSelectedConnId}>
                  <SelectTrigger id="sync-conn">
                    <SelectValue placeholder="Choose connection" />
                  </SelectTrigger>
                  <SelectContent>
                    {connections.map((conn) => (
                      <SelectItem key={conn.id} value={conn.id}>
                        {conn.label} ({conn.platform})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Jobs</Label>
                  <button
                    type="button"
                    className="text-xs text-primary hover:underline"
                    onClick={() =>
                      setSelectedJobs(
                        selectedJobs.length === ALL_JOBS.length ? [] : [...ALL_JOBS],
                      )
                    }
                  >
                    {selectedJobs.length === ALL_JOBS.length ? 'Clear all' : 'Select all'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/20 p-3">
                  {ALL_JOBS.map((job) => {
                    const checked = selectedJobs.includes(job);
                    return (
                      <label
                        key={job}
                        className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleJob(job)}
                          className="h-3.5 w-3.5 rounded border-border accent-primary"
                        />
                        <span className="font-mono text-[11px]">{job}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sync-from">From Date (optional)</Label>
                  <Input
                    id="sync-from"
                    type="date"
                    value={fromDate}
                    max={toDate || undefined}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sync-to">To Date (optional)</Label>
                  <Input
                    id="sync-to"
                    type="date"
                    value={toDate}
                    min={fromDate || undefined}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </div>
              </div>

              {formError && <p className="text-xs text-rose-500">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                  disabled={runSyncMutation.isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={runSyncMutation.isPending}>
                  {runSyncMutation.isPending ? 'Running…' : 'Start Sync'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
