import type {
  ConnectionDiagnostic,
  ConnectionItem,
  MarketingConnectionDiagnostic,
  MarketingIntegrationItem,
  MarketingProvider,
} from '@adpilot/shared';
import { Activity, CheckCircle2, Globe, KeyRound, Pencil, Plus, XCircle } from 'lucide-react';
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
import { MarketingIntegrationDialog } from './MarketingIntegrationDialog';
import {
  useConnectionsHealth,
  useConnectionsList,
  useMarketingIntegrations,
  useTestConnectionMutation,
  useTestMarketingIntegrationMutation,
} from './queries';

const MARKETING_PROVIDERS: readonly MarketingProvider[] = ['GA4', 'GSC'];

export function ConnectionsView(): React.ReactElement {
  const listQuery = useConnectionsList();
  const healthQuery = useConnectionsHealth();
  const marketingQuery = useMarketingIntegrations();
  const testMutation = useTestConnectionMutation();
  const testMarketingMutation = useTestMarketingIntegrationMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ConnectionItem | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [latestResults, setLatestResults] = useState<Record<string, ConnectionDiagnostic>>({});

  const [mktDialogProvider, setMktDialogProvider] = useState<MarketingProvider | null>(null);
  const [mktTestingProvider, setMktTestingProvider] = useState<MarketingProvider | null>(null);
  const [mktResults, setMktResults] = useState<
    Partial<Record<MarketingProvider, MarketingConnectionDiagnostic>>
  >({});

  const marketingByProvider = new Map<MarketingProvider, MarketingIntegrationItem>(
    (marketingQuery.data?.data ?? []).map((item) => [item.provider, item]),
  );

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

  const handleTestMarketing = async (provider: MarketingProvider) => {
    setMktTestingProvider(provider);
    try {
      const diag = await testMarketingMutation.mutateAsync(provider);
      setMktResults((prev) => ({ ...prev, [provider]: diag }));
      toast.success(`${provider} check finished: ${diag.status}`);
    } catch (err) {
      toast.error(
        isApiError(err) ? `${err.message} (${err.code})` : `${provider} connection test failed.`,
      );
    } finally {
      setMktTestingProvider(null);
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

      <div className="mt-8 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Website &amp; Search Integrations (GA4 &amp; Google Search Console)
          </h2>
          <p className="text-xs text-muted-foreground">
            Configure GA4 Data API v1beta property credentials and Search Console verification for Web Traffic &amp; SEO analytics.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {MARKETING_PROVIDERS.map((provider) => {
            const item = marketingByProvider.get(provider);
            const diag = mktResults[provider];
            const isTesting = mktTestingProvider === provider;

            return (
              <Card key={provider}>
                <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="gap-1 font-mono text-[10px]">
                        <Globe className="h-3 w-3" />
                        {provider}
                      </Badge>
                      <StatusBadge status={item?.status ?? 'PENDING'} />
                      <Badge variant="outline" className="text-[10px]">
                        {item?.mode ?? 'DEMO'}
                      </Badge>
                    </div>
                    <CardTitle className="text-base">
                      {item?.label ??
                        (provider === 'GA4' ? 'Google Analytics 4' : 'Google Search Console')}
                    </CardTitle>
                    <CardDescription>
                      {provider === 'GA4' ? 'Property ID' : 'Site URL'}:{' '}
                      <span className="font-mono text-foreground">
                        {item?.externalPropertyId ?? 'Not configured'}
                      </span>
                    </CardDescription>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setMktDialogProvider(provider)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Configure
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isTesting}
                      onClick={() => void handleTestMarketing(provider)}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      {isTesting ? 'Testing…' : 'Test Connection'}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <KeyRound className="h-3.5 w-3.5" />
                      {item?.hasCredentials ? 'OAuth credentials encrypted' : 'Demo / env fallback'}
                    </span>
                    <span>· Last synced: {fmtDateTime(item?.lastSyncedAt)}</span>
                  </div>

                  {item?.lastError && (
                    <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-400">
                      {item.lastError}
                    </div>
                  )}

                  {diag && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <div className="flex items-center gap-2 text-xs font-medium">
                        {diag.ok ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-500" />
                        )}
                        <span>
                          Diagnostic: {diag.status} (Checked {fmtDateTime(diag.checkedAt)})
                        </span>
                      </div>
                      {diag.whatToFix.length > 0 && (
                        <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                          {diag.whatToFix.map((fix, idx) => (
                            <li key={idx}>{fix}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <ConnectionCredentialsDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
      />

      <MarketingIntegrationDialog
        open={mktDialogProvider !== null}
        onOpenChange={(open) => !open && setMktDialogProvider(null)}
        provider={mktDialogProvider}
        existing={mktDialogProvider ? (marketingByProvider.get(mktDialogProvider) ?? null) : null}
      />
    </PageShell>
  );
}
