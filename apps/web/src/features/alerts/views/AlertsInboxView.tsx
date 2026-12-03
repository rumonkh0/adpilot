import type { AlertItem, AlertSeverityType, AlertStatusType } from '@adpilot/shared';
import { Bell, Check, CheckCheck, ExternalLink, Radar } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { useGlobalFilters, useRightPanel } from '@/core/workspace';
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
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import {
  useAlertsList,
  useDetectAlertsMutation,
  useUpdateAlertStatusMutation,
} from '../queries';

export function AlertsInboxView(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const { openPanel, closePanel } = useRightPanel();
  const [statusFilter, setStatusFilter] = useState<AlertStatusType | 'ALL'>('OPEN');
  const [severityFilter, setSeverityFilter] = useState<AlertSeverityType | 'ALL'>('ALL');

  const query = useAlertsList({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    severity: severityFilter === 'ALL' ? undefined : severityFilter,
    platform: filters.platform,
  });
  const detectMutation = useDetectAlertsMutation();
  const updateStatusMutation = useUpdateAlertStatusMutation();

  const items = useMemo(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );

  const handleDetect = async () => {
    try {
      const res = await detectMutation.mutateAsync({ from: filters.from, to: filters.to });
      toast.success(`Alert scan finished: ${res.detected} alert(s) detected or refreshed.`);
    } catch (err) {
      toast.error(isApiError(err) ? err.message : 'Failed to run alert detection.');
    }
  };

  const inspectAlert = (alert: AlertItem) => {
    openPanel({
      title: alert.title,
      subtitle: `${alert.type} · Detected ${fmtDateTime(alert.detectedAt)}`,
      badge: alert.severity,
      content: (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={alert.status} />
            <StatusBadge status={alert.severity} />
            {alert.platform && <PlatformBadge platform={alert.platform} />}
          </div>
          <p className="leading-relaxed text-foreground">{alert.message}</p>
          {alert.data && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Diagnostic Context
              </div>
              <pre className="max-h-60 overflow-auto rounded-md border border-border bg-muted/30 p-2.5 font-mono text-[11px]">
                {JSON.stringify(alert.data, null, 2)}
              </pre>
            </div>
          )}
          {alert.entityType === 'CAMPAIGN' && alert.entityId && (
            <Button asChild size="sm" className="w-full" onClick={closePanel}>
              <Link to={`/campaigns/${alert.entityId}`}>
                Open Target Campaign
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      ),
    });
  };

  return (
    <PageShell
      title="Operational Alerts"
      description="Monitor pacing anomalies, creative fatigue, and disapproved ads across accounts."
      showFilters={false}
      actions={
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={detectMutation.isPending}
          onClick={() => void handleDetect()}
        >
          <Radar className="h-3.5 w-3.5" />
          {detectMutation.isPending ? 'Scanning…' : 'Run Detection'}
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as AlertStatusType | 'ALL')}
        >
          <SelectTrigger className="h-8 w-[160px] text-xs">
            <SelectValue placeholder="Filter status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            <SelectItem value="OPEN">Open</SelectItem>
            <SelectItem value="ACKNOWLEDGED">Acknowledged</SelectItem>
            <SelectItem value="RESOLVED">Resolved</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={severityFilter}
          onValueChange={(v) => setSeverityFilter(v as AlertSeverityType | 'ALL')}
        >
          <SelectTrigger className="h-8 w-[160px] text-xs">
            <SelectValue placeholder="Filter severity" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All severities</SelectItem>
            <SelectItem value="CRITICAL">Critical</SelectItem>
            <SelectItem value="WARNING">Warning</SelectItem>
            <SelectItem value="INFO">Info</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isLoading && items.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No alerts match the current filters"
          description="Your monitored campaigns are clean or resolved. Run detection to scan recent data."
          action={{ label: 'Run Detection', onClick: () => void handleDetect() }}
        />
      ) : (
        <div className="space-y-3">
          {items.map((alert) => (
            <Card
              key={alert.id}
              onClick={() => inspectAlert(alert)}
              className="cursor-pointer transition-colors hover:border-border/90"
            >
              <CardHeader className="flex flex-col justify-between gap-3 pb-2 sm:flex-row sm:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={alert.severity} />
                    <StatusBadge status={alert.status} />
                    {alert.platform && <PlatformBadge platform={alert.platform} />}
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {alert.type}
                    </Badge>
                  </div>
                  <CardTitle className="text-sm">{alert.title}</CardTitle>
                </div>

                <div
                  className="flex shrink-0 items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {alert.status === 'OPEN' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      onClick={() =>
                        void updateStatusMutation.mutateAsync({
                          alertId: alert.id,
                          status: 'ACKNOWLEDGED',
                        })
                      }
                    >
                      <Check className="h-3.5 w-3.5" />
                      Acknowledge
                    </Button>
                  )}
                  {alert.status !== 'RESOLVED' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 text-xs"
                      onClick={() =>
                        void updateStatusMutation.mutateAsync({
                          alertId: alert.id,
                          status: 'RESOLVED',
                        })
                      }
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Resolve
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{alert.message}</span>
                <span className="tabular-nums">{fmtDateTime(alert.detectedAt)}</span>
              </CardContent>
            </Card>
          ))}

          {query.hasNextPage && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
              >
                {query.isFetchingNextPage ? 'Loading more…' : 'Load more'}
              </Button>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}
