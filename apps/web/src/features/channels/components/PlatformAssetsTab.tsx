import type {
  AudienceItem,
  ConversionTrackerItem,
  ExperimentItem,
  ExtensionItem,
  Platform,
  ProductCatalogItem,
} from '@adpilot/shared';
import { RefreshCw } from 'lucide-react';
import React, { useMemo } from 'react';
import { toast } from 'sonner';
import { isApiError, useAdAccounts } from '@/core/api';
import { getPlatformConfig } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import {
  DataTable,
  EmptyState,
  KpiCard,
  KpiGrid,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge, Button } from '@/shared/ui';
import { fmtInt } from '@/shared/utils/format';
import {
  usePlatformAudiences,
  usePlatformCatalogs,
  usePlatformExperiments,
  usePlatformExtensions,
  usePlatformLeads,
  usePlatformTrackers,
  useSyncPlatformAssetsMutation,
} from '../queries';

export function PlatformAssetsTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const cfg = getPlatformConfig(platform);
  const { data: accounts = [] } = useAdAccounts();

  const platformAccounts = useMemo(
    () => accounts.filter((a) => a.platform === platform),
    [accounts, platform],
  );
  const activeAccountId =
    filters.accountId && platformAccounts.some((a) => a.id === filters.accountId)
      ? filters.accountId
      : platformAccounts[0]?.id;

  const trackersQuery = usePlatformTrackers(activeAccountId);
  const audiencesQuery = usePlatformAudiences(activeAccountId);
  const extensionsQuery = usePlatformExtensions(activeAccountId);
  const catalogsQuery = usePlatformCatalogs(activeAccountId);
  const experimentsQuery = usePlatformExperiments(activeAccountId);
  const leadsQuery = usePlatformLeads(Boolean(activeAccountId));
  const syncMutation = useSyncPlatformAssetsMutation(activeAccountId);

  const trackers = trackersQuery.data?.data ?? [];
  const audiences = audiencesQuery.data?.data ?? [];
  const extensions = extensionsQuery.data?.data ?? [];
  const catalogs = catalogsQuery.data?.data ?? [];
  const experiments = experimentsQuery.data?.data ?? [];
  const leadsCount = useMemo(() => {
    const extIds = new Set(extensions.map((e) => e.id));
    return (leadsQuery.data?.data ?? []).filter(
      (l) => l.platform === platform || extIds.has(l.extensionId),
    ).length;
  }, [extensions, leadsQuery.data, platform]);

  const trackerCols = useMemo<DataTableColumn<ConversionTrackerItem>[]>(
    () => [
      {
        id: 'name',
        header: 'Tracker / Pixel / Conversion Action',
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-foreground">{row.original.name}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.externalId}
            </div>
          </div>
        ),
      },
      {
        id: 'kind',
        header: 'Type',
        cell: ({ row }) => <Badge variant="outline">{row.original.kind.replace(/_/g, ' ')}</Badge>,
      },
      {
        id: 'category',
        header: 'Category',
        cell: ({ row }) => row.original.category ?? '—',
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  const audienceCols = useMemo<DataTableColumn<AudienceItem>[]>(
    () => [
      {
        id: 'name',
        header: 'Audience',
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-foreground">{row.original.name}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.externalId}
            </div>
          </div>
        ),
      },
      {
        id: 'kind',
        header: 'Kind',
        cell: ({ row }) => <Badge variant="secondary">{row.original.kind.replace(/_/g, ' ')}</Badge>,
      },
      {
        id: 'memberCount',
        header: 'Members / Size',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.memberCount),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  const extensionCols = useMemo<DataTableColumn<ExtensionItem>[]>(
    () => [
      {
        id: 'name',
        header: 'Extension / Lead Form',
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-foreground">{row.original.name}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.externalId}
            </div>
          </div>
        ),
      },
      {
        id: 'kind',
        header: 'Kind',
        cell: ({ row }) => <Badge variant="outline">{row.original.kind.replace(/_/g, ' ')}</Badge>,
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  const catalogCols = useMemo<DataTableColumn<ProductCatalogItem>[]>(
    () => [
      {
        id: 'name',
        header: platform === 'META' ? 'Meta Product Catalog' : 'Merchant Center Feed',
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-foreground">{row.original.name}</div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.externalId}
            </div>
          </div>
        ),
      },
      {
        id: 'itemCount',
        header: 'Catalog Items',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.itemCount),
      },
      {
        id: 'sets',
        header: 'Product Sets',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.productSets?.length ?? 0),
      },
    ],
    [platform],
  );

  const experimentCols = useMemo<DataTableColumn<ExperimentItem>[]>(
    () => [
      {
        id: 'name',
        header: 'Experiment / Split Test',
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-foreground">{row.original.name}</div>
            {row.original.hypothesis && (
              <div className="text-[11px] text-muted-foreground">{row.original.hypothesis}</div>
            )}
          </div>
        ),
      },
      {
        id: 'trafficSplitPct',
        header: 'Traffic Split',
        align: 'right',
        cell: ({ row }) => `${row.original.trafficSplitPct}%`,
      },
      {
        id: 'dates',
        header: 'Schedule',
        cell: ({ row }) =>
          `${row.original.startDate ?? 'Immediate'} → ${row.original.endDate ?? 'Ongoing'}`,
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  if (!activeAccountId) {
    return (
      <EmptyState
        title={`No ${cfg.label} account found`}
        description={`Connect and sync a ${cfg.label} ad account to inspect pixels, audiences, catalogs, and experiments.`}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/60 px-4 py-3">
        <div className="space-y-0.5 text-xs">
          <div className="font-medium text-foreground">{cfg.label} Account Assets &amp; Tracking</div>
          <div className="text-muted-foreground">
            Account: {platformAccounts.find((a) => a.id === activeAccountId)?.name ?? activeAccountId}
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={syncMutation.isPending}
          onClick={() =>
            void syncMutation
              .mutateAsync()
              .then(() => toast.success(`Synced ${cfg.shortLabel} audiences, trackers, and catalogs.`))
              .catch((err) =>
                toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Sync failed.'),
              )
          }
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
          {syncMutation.isPending ? 'Syncing…' : 'Sync Platform Assets'}
        </Button>
      </div>

      <KpiGrid columns={5}>
        <KpiCard
          label={platform === 'META' ? 'Pixels & CAPI Trackers' : 'Conversion Actions'}
          value={fmtInt(trackers.length)}
        />
        <KpiCard label="Audiences" value={fmtInt(audiences.length)} />
        <KpiCard
          label="Extensions & Lead Forms"
          value={fmtInt(extensions.length)}
          subValue={`${fmtInt(leadsCount)} captured leads`}
        />
        <KpiCard
          label={platform === 'META' ? 'Product Catalogs' : 'Merchant Feeds'}
          value={fmtInt(catalogs.length)}
        />
        <KpiCard label="Split Tests" value={fmtInt(experiments.length)} />
      </KpiGrid>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title={platform === 'META' ? 'Meta Pixels & Custom Conversions' : 'Google Conversion Actions'}
          description="Server-side CAPI & Enhanced Conversions conversion destinations"
        >
          <DataTable
            columns={trackerCols}
            data={trackers}
            isLoading={trackersQuery.isLoading}
            emptyTitle="No conversion trackers synced"
            emptyDescription="Click Sync Platform Assets to pull active pixels or conversion actions."
          />
        </SectionCard>

        <SectionCard
          title="Audiences & Customer Lists"
          description={
            platform === 'META'
              ? 'Custom Audiences, Website Remarketing & Lookalikes'
              : 'Customer Match lists & Website Remarketing audiences'
          }
        >
          <DataTable
            columns={audienceCols}
            data={audiences}
            isLoading={audiencesQuery.isLoading}
            emptyTitle="No audiences synced"
            emptyDescription="Click Sync Platform Assets to pull audiences for this account."
          />
        </SectionCard>

        <SectionCard
          title={platform === 'META' ? 'Instant Lead Forms & Assets' : 'Sitelinks, Callouts & Lead Forms'}
          description="Configured lead generation forms and ad extensions"
        >
          <DataTable
            columns={extensionCols}
            data={extensions}
            isLoading={extensionsQuery.isLoading}
            emptyTitle="No extensions or lead forms"
          />
        </SectionCard>

        <SectionCard
          title={platform === 'META' ? 'Dynamic Product Catalogs' : 'Google Merchant Center Links'}
          description="Catalog item counts used for Shopping & Dynamic Product Ads"
        >
          <DataTable
            columns={catalogCols}
            data={catalogs}
            isLoading={catalogsQuery.isLoading}
            emptyTitle="No catalogs synced"
          />
        </SectionCard>
      </div>

      <SectionCard
        title="A/B Split-Test Experiments"
        description={`Controlled experiments running under ${cfg.label}`}
      >
        <DataTable
          columns={experimentCols}
          data={experiments}
          isLoading={experimentsQuery.isLoading}
          emptyTitle="No split-test experiments configured"
        />
      </SectionCard>
    </div>
  );
}
