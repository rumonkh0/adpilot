import type {
  CampaignTableLevel,
  CampaignTableRow,
  EntityStatus,
  Platform,
  SampleConfidence,
} from '@adpilot/shared';
import {
  AlertTriangle,
  ChevronRight,
  DollarSign,
  ExternalLink,
  Layers,
  Pause,
  Play,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getPlatformConfig } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { adPerformancePath, CampaignBudgetDialog, CampaignStatusDialog } from '@/features/campaigns';
import {
  ChartCard,
  DataTable,
  DeltaChip,
  ErrorState,
  MoneyCell,
  SignedMoneyCell,
  StatusBadge,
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
} from '@/shared/ui';
import { fmtDecimal, fmtInt, fmtPct, fmtPctDirect, fmtRoas } from '@/shared/utils/format';
import { useChannelCampaigns } from '../queries';

const CONFIDENCE_VARIANT: Record<SampleConfidence, 'success' | 'info' | 'warning' | 'outline'> = {
  HIGH: 'success',
  MEDIUM: 'info',
  LOW: 'warning',
  INSUFFICIENT: 'outline',
};

function isFalseWinnerRow(row: CampaignTableRow): boolean {
  const tm = row.trueMetrics;
  if (row.hasMetrics === false || !tm || tm.breakEvenRoas === null) return false;
  return row.metrics.roas >= 3.0 && tm.trueRoas < tm.breakEvenRoas;
}

function formatQualityComponent(raw: unknown): string {
  if (typeof raw !== 'string') return '—';
  if (raw.includes('ABOVE')) return 'Above';
  if (raw.includes('BELOW')) return 'Below';
  if (raw.includes('AVERAGE')) return 'Avg';
  return raw;
}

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
    () => query.isPlaceholderData ? [] : query.data?.pages.flatMap((page) => page.data) ?? [],
    [query.data, query.isPlaceholderData],
  );
  const groupsQuery = useChannelCampaigns(
    platform,
    { ...filters, compareTo: 'none' },
    { level: 'ad_group', sort: 'impressions', order: 'desc', limit: 100 },
    level === 'ad',
  );
  const groups = groupsQuery.isPlaceholderData
    ? []
    : groupsQuery.data?.pages.flatMap((page) => page.data) ?? [];
  const selectedGroupName = breadcrumbs.at(-1)?.label;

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
                {item.level === 'ad' || item.level === 'ad_group' ? (
                  <Link
                    className="font-medium text-foreground hover:underline"
                    to={adPerformancePath(item.level === 'ad' ? 'AD' : 'AD_GROUP', item.id)}
                  >
                    {item.name}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{item.name}</span>
                )}
                {item.hasMetrics === false && <Badge variant="outline">No synced metrics</Badge>}
                {item.matchType && (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {item.matchType}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                {item.channelType && <span>{item.channelType}</span>}
                {item.objective && <span>{item.objective}</span>}
                {item.biddingStrategy && (
                  <span className="rounded bg-muted/60 px-1 py-0.5 font-mono text-[10px]">
                    {item.biddingStrategy.replace(/_/g, ' ')}
                  </span>
                )}
                {item.learningStatus && <StatusBadge status={item.learningStatus} />}
                {isFalseWinnerRow(item) && (
                  <Badge variant="danger" className="gap-1 text-[10px]">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    False Winner
                  </Badge>
                )}
                {item.disapprovalReason && (
                  <Badge variant="danger" className="text-[10px]">
                    {item.disapprovalReason}
                  </Badge>
                )}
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
            <MoneyCell micros={row.original.hasMetrics === false ? null : row.original.metrics.costMicros} currency={row.original.currency} />
            {row.original.hasMetrics !== false && row.original.deltaPct?.costMicros !== undefined && (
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
        cell: ({ row }) => row.original.hasMetrics === false ? '—' : fmtInt(row.original.metrics.impressions),
      },
      {
        id: 'clicks',
        header: 'Clicks',
        sortKey: 'clicks',
        align: 'right',
        cell: ({ row }) => row.original.hasMetrics === false ? '—' : fmtInt(row.original.metrics.clicks),
      },
      {
        id: 'ctr',
        header: 'CTR',
        sortKey: 'ctr',
        align: 'right',
        cell: ({ row }) => row.original.hasMetrics === false ? '—' : fmtPct(row.original.metrics.ctr),
      },
      {
        id: 'cpcMicros',
        header: 'CPC',
        sortKey: 'cpcMicros',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.hasMetrics === false || row.original.metrics.clicks === 0 ? null : row.original.metrics.cpcMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'cpmMicros',
        header: 'CPM',
        sortKey: 'cpmMicros',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.hasMetrics === false || row.original.metrics.impressions === 0 ? null : row.original.metrics.cpmMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'conversions',
        header: 'Conv.',
        sortKey: 'conversions',
        align: 'right',
        cell: ({ row }) => row.original.hasMetrics === false ? '—' : fmtDecimal(row.original.metrics.conversions),
      },
      {
        id: 'conversionValueMicros',
        header: 'Conv. Val',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.hasMetrics === false ? null : row.original.metrics.conversionValueMicros}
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
            <span className="font-semibold">{fmtRoas(row.original.hasMetrics === false || row.original.metrics.costMicros === '0' ? null : row.original.metrics.roas)}</span>
            {row.original.hasMetrics !== false && row.original.deltaPct?.roas !== undefined && (
              <div>
                <DeltaChip deltaPct={row.original.deltaPct.roas} metric="roas" />
              </div>
            )}
          </div>
        ),
      },
    ];

    if (level === 'campaign' || level === 'ad') {
      baseCols.push(
        {
          id: 'trueRoas',
          header: 'True ROAS',
          sortKey: 'trueRoas',
          align: 'right',
          cell: ({ row }) => {
            const tm = row.original.trueMetrics;
            if (!tm) return '—';
            const belowBe = tm.breakEvenRoas !== null && tm.trueRoas < tm.breakEvenRoas;
            return (
              <div className="space-y-0.5">
                <span
                  className={
                    belowBe
                      ? 'font-semibold text-rose-500'
                      : 'font-semibold text-emerald-500'
                  }
                >
                  {fmtRoas(tm.trueRoas)}
                </span>
                <div className="text-[10px] text-muted-foreground">
                  {tm.breakEvenRoas !== null ? `BE ${fmtRoas(tm.breakEvenRoas)}` : 'BE —'}
                </div>
              </div>
            );
          },
        },
        {
          id: 'truePoas',
          header: 'True POAS',
          sortKey: 'truePoas',
          align: 'right',
          cell: ({ row }) => {
            const tm = row.original.trueMetrics;
            if (!tm) return '—';
            return (
              <div className="space-y-0.5">
                <span
                  className={
                    tm.truePoas >= 1
                      ? 'font-semibold text-emerald-500'
                      : tm.truePoas > 0
                        ? 'font-semibold text-amber-500'
                        : 'font-semibold text-rose-500'
                  }
                >
                  {fmtRoas(tm.truePoas)}
                </span>
                <div className="text-[10px] text-muted-foreground">
                  <SignedMoneyCell
                    micros={tm.trueGrossProfitMicros}
                    currency={row.original.currency}
                    compact
                  />
                </div>
              </div>
            );
          },
        },
        {
          id: 'validOrders',
          header: 'Valid Orders',
          align: 'right',
          cell: ({ row }) => {
            const tm = row.original.trueMetrics;
            if (!tm) return '—';
            return (
              <div className="space-y-0.5">
                <div className="font-mono tabular-nums">{fmtInt(tm.validOrders)}</div>
                <div className="flex items-center justify-end gap-1">
                  {tm.platformOverClaimPct !== null && (
                    <span className="text-[10px] text-muted-foreground">
                      {tm.platformOverClaimPct > 0 ? '+' : ''}
                      {fmtPctDirect(tm.platformOverClaimPct, 0)} claim
                    </span>
                  )}
                  <Badge variant={CONFIDENCE_VARIANT[tm.sampleConfidence]} className="px-1 py-0 text-[9px]">
                    {tm.sampleConfidence}
                  </Badge>
                </div>
              </div>
            );
          },
        },
      );
    }

    if (platform === 'GOOGLE' && level === 'campaign') {
      baseCols.push(
        {
          id: 'impressionShare',
          header: 'Impr. Share',
          sortKey: 'impressionShare',
          align: 'right',
          cell: ({ row }) => fmtPct(row.original.metrics.impressionShare, 1),
        },
        {
          id: 'lostIsBudget',
          header: 'Lost IS (Bud / Rank)',
          align: 'right',
          cell: ({ row }) => {
            const lostB = row.original.metrics.lostIsBudget;
            const lostR = row.original.metrics.lostIsRank;
            if (lostB === null && lostR === null) return '—';
            return (
              <div className="space-y-0.5 font-mono text-[11px] tabular-nums">
                <div className={lostB && lostB >= 0.2 ? 'font-semibold text-amber-500' : ''}>
                  Bud: {fmtPct(lostB, 1)}
                </div>
                <div className="text-muted-foreground">Rank: {fmtPct(lostR, 1)}</div>
              </div>
            );
          },
        },
      );
    }

    if (platform === 'GOOGLE' && level === 'keyword') {
      baseCols.push(
        {
          id: 'qualityScore',
          header: 'QS',
          sortKey: 'qualityScore',
          align: 'right',
          cell: ({ row }) => {
            const qs = row.original.quality?.['qualityScore'];
            if (typeof qs !== 'number') return '—';
            return (
              <Badge variant={qs >= 7 ? 'success' : qs <= 4 ? 'danger' : 'warning'}>
                {qs}/10
              </Badge>
            );
          },
        },
        {
          id: 'qsComponents',
          header: 'QS Diagnostics',
          cell: ({ row }) => {
            const q = row.original.quality;
            if (!q) return '—';
            return (
              <div className="flex flex-wrap gap-1 text-[10px]">
                <Badge variant="outline">CTR: {formatQualityComponent(q['expectedCtr'])}</Badge>
                <Badge variant="outline">Rel: {formatQualityComponent(q['adRelevance'])}</Badge>
                <Badge variant="outline">
                  LP: {formatQualityComponent(q['landingPageExperience'])}
                </Badge>
              </div>
            );
          },
        },
      );
    }

    if (platform === 'META' && (level === 'campaign' || level === 'ad')) {
      baseCols.push(
        {
          id: 'reach',
          header: 'Reach / Freq.',
          sortKey: 'frequency',
          align: 'right',
          cell: ({ row }) => (
            <div className="space-y-0.5 tabular-nums">
              <div>{fmtInt(row.original.metrics.reach)}</div>
              <div
                className={
                  (row.original.metrics.frequency ?? 0) >= 3
                    ? 'text-[11px] font-semibold text-amber-500'
                    : 'text-[11px] text-muted-foreground'
                }
              >
                {row.original.metrics.frequency !== null && row.original.metrics.frequency !== undefined
                  ? `${row.original.metrics.frequency.toFixed(2)}x`
                  : '—'}
              </div>
            </div>
          ),
        },
        {
          id: 'videoRates',
          header: 'Hook / Hold',
          align: 'right',
          cell: ({ row }) => {
            const m = row.original.metrics;
            if (!m.videoViews3s || m.impressions <= 0) return '—';
            const hook = m.videoViews3s / m.impressions;
            const hold = m.thruPlays ? m.thruPlays / m.videoViews3s : 0;
            return (
              <div className="space-y-0.5 font-mono text-[11px] tabular-nums">
                <div>Hook: {fmtPct(hook, 1)}</div>
                <div className="text-muted-foreground">Hold: {fmtPct(hold, 1)}</div>
              </div>
            );
          },
        },
      );
      if (level === 'ad') {
        baseCols.push({
          id: 'metaRankings',
          header: 'Ad Rankings',
          cell: ({ row }) => {
            const q = row.original.quality;
            if (!q) return '—';
            return (
              <div className="flex flex-wrap gap-1 text-[10px]">
                <Badge variant="outline">Q: {formatQualityComponent(q['qualityRanking'])}</Badge>
                <Badge variant="outline">
                  E: {formatQualityComponent(q['engagementRanking'])}
                </Badge>
                <Badge variant="outline">
                  C: {formatQualityComponent(q['conversionRanking'])}
                </Badge>
              </div>
            );
          },
        });
      }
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

          {level === 'ad' && (
            <>
              <Select
                value={parentId ?? 'ALL'}
                onValueChange={(value) => {
                  const group = groups.find((item) => item.id === value);
                  if (!group) {
                    handleLevelChange('ad');
                    return;
                  }
                  setParentId(group.id);
                  setBreadcrumbs([
                    { label: 'All Ads', level: 'ad' },
                    { label: group.name, level: 'ad', parentId: group.id },
                  ]);
                }}
              >
                <SelectTrigger aria-label={`Filter by ${platformCfg.adGroupLabel}`} className="h-8 w-[190px] text-xs">
                  <SelectValue placeholder={`All ${platformCfg.adGroupPluralLabel}`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All {platformCfg.adGroupPluralLabel}</SelectItem>
                  {parentId && !groups.some(({ id }) => id === parentId) && (
                    <SelectItem value={parentId}>{selectedGroupName ?? 'Selected group'}</SelectItem>
                  )}
                  {groups.map((group) => <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {groupsQuery.hasNextPage && (
                <Button variant="ghost" size="sm" disabled={groupsQuery.isFetchingNextPage} onClick={() => void groupsQuery.fetchNextPage()}>
                  Load more groups
                </Button>
              )}
              {groupsQuery.isError && (
                <Button variant="ghost" size="sm" onClick={() => void groupsQuery.refetch()}>Retry group list</Button>
              )}
            </>
          )}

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
        isLoading={(query.isLoading || query.isPlaceholderData) && rows.length === 0}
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

      {(level === 'campaign' || level === 'ad') && rows.some((r) => r.hasMetrics !== false && Boolean(r.trueMetrics)) && (
        <ChartCard
          title="Platform ROAS vs. True Delivered ROAS & Break-Even"
          description="Detects False Winners where platform-reported ROAS exceeds true net-delivered return below break-even"
          isLoading={query.isLoading && rows.length === 0}
          isEmpty={rows.length === 0}
          heightClassName="h-[260px]"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows.filter((r) => r.hasMetrics !== false).slice(0, 10).map((r) => ({
                name: r.name.length > 22 ? `${r.name.slice(0, 21)}…` : r.name,
                platformRoas: Number(r.metrics.roas.toFixed(2)),
                trueRoas: Number((r.trueMetrics?.trueRoas ?? 0).toFixed(2)),
                breakEvenRoas: Number((r.trueMetrics?.breakEvenRoas ?? 0).toFixed(2)),
              }))}
              margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis unit="x" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <RechartsTooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="platformRoas" name="Platform ROAS" fill="#6366f1" radius={[3, 3, 0, 0]} />
              <Bar dataKey="trueRoas" name="True ROAS" fill="#10b981" radius={[3, 3, 0, 0]} />
              <Bar dataKey="breakEvenRoas" name="Break-Even ROAS" fill="#f59e0b" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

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
