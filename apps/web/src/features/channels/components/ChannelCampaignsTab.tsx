import type {
  CampaignTableLevel,
  CampaignTableRow,
  EntityStatus,
  Platform,
} from '@adpilot/shared';
import { ChevronRight, DollarSign, ExternalLink, Layers, Pause, Play } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPlatformConfig } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { CampaignBudgetDialog, CampaignStatusDialog } from '@/features/campaigns';
import {
  DataTable,
  DeltaChip,
  ErrorState,
  MoneyCell,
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
import { fmtDecimal, fmtInt, fmtPct, fmtRoas } from '@/shared/utils/format';
import { useChannelCampaigns } from '../queries';

interface DrillCrumb {
  label: string;
  level: CampaignTableLevel;
  parentId?: string;
}

export function ChannelCampaignsTab({
  platform,
}: {
  platform: Platform;
}): React.ReactElement {
  const { filters } = useGlobalFilters();
  const platformCfg = getPlatformConfig(platform);

  const [level, setLevel] = useState<CampaignTableLevel>('campaign');
  const [parentId, setParentId] = useState<string | undefined>(undefined);
  const [breadcrumbs, setBreadcrumbs] = useState<DrillCrumb[]>([
    { label: 'All Campaigns', level: 'campaign' },
  ]);
  const [status, setStatus] = useState<EntityStatus | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('costMicros');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [statusTarget, setStatusTarget] = useState<{
    row: CampaignTableRow;
    entityType: 'CAMPAIGN' | 'AD_GROUP';
    targetStatus: 'ACTIVE' | 'PAUSED';
  } | null>(null);
  const [budgetTarget, setBudgetTarget] = useState<{
    row: CampaignTableRow;
    entityType: 'CAMPAIGN' | 'AD_GROUP';
  } | null>(null);

  const query = useChannelCampaigns(platform, filters, {
    level,
    status,
    parentId,
    q: search.trim() || undefined,
    sort,
    order,
  });

  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.data) ?? [],
    [query.data],
  );

  const handleDrillDown = (row: CampaignTableRow, targetLevel: CampaignTableLevel) => {
    setLevel(targetLevel);
    setParentId(row.id);
    setBreadcrumbs((prev) => [
      ...prev,
      { label: row.name, level: targetLevel, parentId: row.id },
    ]);
  };

  const handleCrumbClick = (idx: number) => {
    const target = breadcrumbs[idx];
    if (!target) return;
    setLevel(target.level);
    setParentId(target.parentId);
    setBreadcrumbs(breadcrumbs.slice(0, idx + 1));
  };

  const handleLevelChange = (nextLevel: CampaignTableLevel) => {
    setLevel(nextLevel);
    setParentId(undefined);
    const labelMap: Record<CampaignTableLevel, string> = {
      campaign: 'All Campaigns',
      ad_group: `All ${platformCfg.adGroupPluralLabel}`,
      ad: 'All Ads',
      keyword: 'All Keywords',
    };
    setBreadcrumbs([{ label: labelMap[nextLevel], level: nextLevel }]);
  };

  const columns = useMemo<DataTableColumn<CampaignTableRow>[]>(() => {
    const baseCols: DataTableColumn<CampaignTableRow>[] = [
      {
        id: 'name',
        header:
          level === 'campaign'
            ? 'Campaign'
            : level === 'ad_group'
              ? platformCfg.adGroupLabel
              : level === 'keyword'
                ? 'Keyword'
                : 'Ad',
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-[200px] space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">{item.name}</span>
                {item.matchType && (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {item.matchType}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                {item.channelType && <span>{item.channelType}</span>}
                {item.objective && <span>{item.objective}</span>}
                {item.learningStatus && <StatusBadge status={item.learningStatus} />}
              </div>
            </div>
          );
        },
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: 'budget',
        header: 'Daily Budget',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.dailyBudgetMicros}
            currency={row.original.currency}
          />
        ),
      },
      {
        id: 'costMicros',
        header: 'Spend',
        sortKey: 'costMicros',
        align: 'right',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <MoneyCell micros={row.original.metrics.costMicros} currency={row.original.currency} />
            {row.original.deltaPct?.costMicros !== undefined && (
              <div>
                <DeltaChip deltaPct={row.original.deltaPct.costMicros} metric="costMicros" />
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'impressions',
        header: 'Impr.',
        sortKey: 'impressions',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.metrics.impressions),
      },
      {
        id: 'clicks',
        header: 'Clicks',
        sortKey: 'clicks',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.metrics.clicks),
      },
      {
        id: 'ctr',
        header: 'CTR',
        sortKey: 'ctr',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.metrics.ctr),
      },
      {
        id: 'cpcMicros',
        header: 'CPC',
        sortKey: 'cpcMicros',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.metrics.cpcMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'cpmMicros',
        header: 'CPM',
        sortKey: 'cpmMicros',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.metrics.cpmMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'conversions',
        header: 'Conv.',
        sortKey: 'conversions',
        align: 'right',
        cell: ({ row }) => fmtDecimal(row.original.metrics.conversions),
      },
      {
        id: 'conversionValueMicros',
        header: 'Conv. Val',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.metrics.conversionValueMicros}
            currency={row.original.currency}
            compact
          />
        ),
      },
      {
        id: 'cpaMicros',
        header: 'CPA',
        sortKey: 'cpaMicros',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.metrics.cpaMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'roas',
        header: 'ROAS',
        sortKey: 'roas',
        align: 'right',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <span className="font-semibold">{fmtRoas(row.original.metrics.roas)}</span>
            {row.original.deltaPct?.roas !== undefined && (
              <div>
                <DeltaChip deltaPct={row.original.deltaPct.roas} metric="roas" />
              </div>
            )}
          </div>
        ),
      },
    ];

    if (platform === 'GOOGLE' && level === 'campaign') {
      baseCols.push({
        id: 'impressionShare',
        header: 'Impr. Share',
        sortKey: 'impressionShare',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.metrics.impressionShare, 1),
      });
    }

    if (platform === 'META') {
      baseCols.push({
        id: 'frequency',
        header: 'Freq.',
        sortKey: 'frequency',
        align: 'right',
        cell: ({ row }) =>
          row.original.metrics.frequency !== null && row.original.metrics.frequency !== undefined
            ? row.original.metrics.frequency.toFixed(2)
            : '—',
      });
    }

    baseCols.push({
      id: 'actions',
      header: '',
      align: 'right',
      cell: ({ row }) => {
        const item = row.original;
        const canToggle = item.status === 'ACTIVE' || item.status === 'PAUSED';
        const nextStatus: 'ACTIVE' | 'PAUSED' =
          item.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
        return (
          <div
            className="inline-flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {level === 'campaign' && (
              <>
                {canToggle && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    title={nextStatus === 'ACTIVE' ? 'Activate campaign' : 'Pause campaign'}
                    onClick={() =>
                      setStatusTarget({
                        row: item,
                        entityType: 'CAMPAIGN',
                        targetStatus: nextStatus,
                      })
                    }
                  >
                    {nextStatus === 'ACTIVE' ? (
                      <Play className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Pause className="h-3.5 w-3.5 text-amber-500" />
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  title="Edit campaign budget"
                  onClick={() => setBudgetTarget({ row: item, entityType: 'CAMPAIGN' })}
                >
                  <DollarSign className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => handleDrillDown(item, 'ad_group')}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>{platformCfg.adGroupPluralLabel}</span>
                </Button>
                <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
                  <Link to={`/campaigns/${item.id}`} title="Campaign detail">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </>
            )}
            {level === 'ad_group' && (
              <>
                {canToggle && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    title={nextStatus === 'ACTIVE' ? 'Activate' : 'Pause'}
                    onClick={() =>
                      setStatusTarget({
                        row: item,
                        entityType: 'AD_GROUP',
                        targetStatus: nextStatus,
                      })
                    }
                  >
                    {nextStatus === 'ACTIVE' ? (
                      <Play className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Pause className="h-3.5 w-3.5 text-amber-500" />
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  title="Edit budget"
                  onClick={() => setBudgetTarget({ row: item, entityType: 'AD_GROUP' })}
                >
                  <DollarSign className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => handleDrillDown(item, 'ad')}
                >
                  Ads
                </Button>
                {platformCfg.supportsKeywords && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => handleDrillDown(item, 'keyword')}
                  >
                    Keywords
                  </Button>
                )}
              </>
            )}
          </div>
        );
      },
    });

    return baseCols;
  }, [level, platform, platformCfg]);

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Drill-down trail" className="flex flex-wrap items-center gap-1.5 text-xs">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={`${crumb.level}-${idx}`}>
              {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
              <button
                type="button"
                onClick={() => handleCrumbClick(idx)}
                className={
                  idx === breadcrumbs.length - 1
                    ? 'font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }
              >
                {crumb.label}
              </button>
            </React.Fragment>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={level}
            onValueChange={(val) => handleLevelChange(val as CampaignTableLevel)}
          >
            <SelectTrigger className="h-8 w-[145px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="campaign">Campaigns</SelectItem>
              <SelectItem value="ad_group">{platformCfg.adGroupPluralLabel}</SelectItem>
              <SelectItem value="ad">Ads</SelectItem>
              {platformCfg.supportsKeywords && <SelectItem value="keyword">Keywords</SelectItem>}
            </SelectContent>
          </Select>

          <Select
            value={status ?? 'ALL'}
            onValueChange={(val) =>
              setStatus(val === 'ALL' ? undefined : (val as EntityStatus))
            }
          >
            <SelectTrigger className="h-8 w-[140px] text-xs">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="PAUSED">Paused</SelectItem>
              <SelectItem value="PENDING_REVIEW">Pending Review</SelectItem>
              <SelectItem value="DISAPPROVED">Disapproved</SelectItem>
              <SelectItem value="ARCHIVED">Archived</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        isLoading={query.isLoading && rows.length === 0}
        sort={sort}
        order={order}
        onSortChange={(nextSort, nextOrder) => {
          setSort(nextSort);
          setOrder(nextOrder);
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={`Filter ${level.replace('_', ' ')} by name…`}
        hasMore={Boolean(query.hasNextPage)}
        onLoadMore={() => void query.fetchNextPage()}
        isLoadingMore={query.isFetchingNextPage}
      />

      {statusTarget && (
        <CampaignStatusDialog
          open={statusTarget !== null}
          onOpenChange={(open) => !open && setStatusTarget(null)}
          entityType={statusTarget.entityType}
          entityId={statusTarget.row.id}
          entityName={statusTarget.row.name}
          currentStatus={statusTarget.row.status}
          targetStatus={statusTarget.targetStatus}
          campaignIdForInvalidation={
            statusTarget.entityType === 'AD_GROUP'
              ? (statusTarget.row.parentId ?? undefined)
              : undefined
          }
        />
      )}

      {budgetTarget && (
        <CampaignBudgetDialog
          open={budgetTarget !== null}
          onOpenChange={(open) => !open && setBudgetTarget(null)}
          entityType={budgetTarget.entityType}
          entityId={budgetTarget.row.id}
          entityName={budgetTarget.row.name}
          currency={budgetTarget.row.currency}
          currentDailyBudgetMicros={budgetTarget.row.dailyBudgetMicros}
          campaignIdForInvalidation={
            budgetTarget.entityType === 'AD_GROUP'
              ? (budgetTarget.row.parentId ?? undefined)
              : undefined
          }
        />
      )}
    </div>
  );
}
