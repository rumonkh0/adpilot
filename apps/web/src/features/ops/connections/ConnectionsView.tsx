import type { ConnectionDiagnostic, ConnectionItem } from '@adpilot/shared';
import { Activity, CheckCircle2, KeyRound, Pencil, Plus, XCircle } from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import {
  EmptyState,
  ErrorState,
  PageShell,
  PlatformBadge,
  StatusBadge,
} from '@/shared/patterns';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import { ConnectionCredentialsDialog } from './ConnectionCredentialsDialog';
import {
  useConnectionsHealth,
  useConnectionsList,
  useTestConnectionMutation,
} from './queries';

export function ConnectionsView(): React.ReactElement {
  const listQuery = useConnectionsList();
  const healthQuery = useConnectionsHealth();
  const testMutation = useTestConnectionMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ConnectionItem | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [latestResults, setLatestResults] = useState<Record<string, ConnectionDiagnostic>>({});

  const connections = listQuery.data?.data ?? [];
  const healthByConnId = new Map(
    (healthQuery.data?.connections ?? []).map((c) => [c.connectionId, c]),
  );

  const handleTest = async (conn: ConnectionItem) => {
    setTestingId(conn.id);
    try {
      const diag = await testMutation.mutateAsync({
        platform: conn.platform,
        connectionId: conn.id,
      });
      setLatestResults((prev) => ({ ...prev, [conn.id]: diag }));
      toast.success(`Diagnostics completed for ${conn.label}: ${diag.status}`);
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Connection test failed.');
    } finally {
      setTestingId(null);
    }
  };

  return (
    <PageShell
      title="Connections & Health"
      description="Manage encrypted Google Ads & Meta Ads credentials, scopes, and diagnostics."
      showFilters={false}
      actions={
        <div className="flex items-center gap-2">
          {healthQuery.data && (
            <StatusBadge
              status={healthQuery.data.overall}
              label={`Overall: ${healthQuery.data.overall}`}
            />
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Connection
          </Button>
        </div>
      }
    >
      {listQuery.isError ? (
        <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
      ) : listQuery.isLoading && connections.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full" />
          ))}
        </div>
      ) : connections.length === 0 ? (
        <EmptyState
          title="No connections configured"
          description="Add a Google Ads or Meta Ads connection to sync accounts and campaigns."
          action={{
            label: 'Add Connection',
            onClick: () => {
              setEditing(null);
              setDialogOpen(true);
            },
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {connections.map((conn) => {
            const diag = latestResults[conn.id] ?? healthByConnId.get(conn.id);
            const isTesting = testingId === conn.id;

            return (
              <Card key={conn.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <PlatformBadge platform={conn.platform} />
                      <StatusBadge status={conn.status} />
                      <Badge variant="outline" className="text-[10px]">
                        {conn.mode}
                      </Badge>
                    </div>
                    <CardTitle className="text-base">{conn.label}</CardTitle>
                    <CardDescription>
                      Last checked: {fmtDateTime(conn.lastCheckedAt)} ·{' '}
                      {conn.hasCredentials ? 'Credentials stored' : 'Demo / no credentials'}
                    </CardDescription>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(conn);
                        setDialogOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isTesting}
                      onClick={() => void handleTest(conn)}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      {isTesting ? 'Testing…' : 'Test'}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 text-xs">
                  {conn.lastError && (
                    <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-500">
                      {conn.lastError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>
                      Token expiry:{' '}
                      {conn.tokenExpiresAt ? fmtDateTime(conn.tokenExpiresAt) : 'Non-expiring / Demo'}
                    </span>
                    {conn.accessLevel && <span>· Access: {conn.accessLevel}</span>}
                  </div>

                  {conn.grantedScopes && conn.grantedScopes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {conn.grantedScopes.map((scope) => (
                        <Badge key={scope} variant="secondary" className="font-mono text-[10px]">
                          {scope}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {conn.accounts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Linked Accounts ({conn.accounts.length})
                      </div>
                      <div className="divide-y divide-border rounded-md border border-border bg-muted/20">
                        {conn.accounts.map((acc) => (
                          <div
                            key={acc.id}
                            className="flex items-center justify-between px-3 py-2"
                          >
                            <div>
                              <span className="font-medium text-foreground">{acc.name}</span>
                              <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                                {acc.externalId}
                              </span>
                            </div>
                            <span className="text-muted-foreground">
                              {acc.currency} · {acc.timezone}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {diag && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Diagnostic Checks
                      </div>
                      <div className="space-y-1.5">
                        {diag.checks.map((chk, idx) => (
                          <div
                            key={`${chk.name}-${idx}`}
                            className="flex items-start gap-2 rounded-md border border-border bg-card px-2.5 py-1.5"
                          >
                            {chk.ok ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            ) : (
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                            )}
                            <div className="min-w-0 flex-1">
                              <span className="font-mono font-medium text-foreground">
                                {chk.name}
                              </span>
                              {chk.value && (
                                <span className="ml-2 text-muted-foreground">{chk.value}</span>
                              )}
                              {chk.message && (
                                <div className="text-rose-500">{chk.message}</div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {diag.whatToFix.length > 0 && (
                        <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5">
                          <div className="font-semibold text-amber-500">Recommended Fixes</div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-foreground">
                            {diag.whatToFix.map((fix, idx) => (
                              <li key={idx}>{fix}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConnectionCredentialsDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
      />
    </PageShell>
  );
}
