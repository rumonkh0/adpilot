import type { Platform } from '@adpilot/shared';
import { Film, Image as ImageIcon } from 'lucide-react';
import React, { useMemo, useState } from 'react';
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
import { useGlobalFilters } from '@/core/workspace';
import { ChartCard, EmptyState, ErrorState, MoneyCell } from '@/shared/patterns';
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
import {
  fmtDecimal,
  fmtInt,
  fmtPct,
  fmtRoas,
  microsToChartNumber,
} from '@/shared/utils/format';
import { useCreatives } from '../queries';

type CreativeChartMode = 'roas' | 'cost' | 'ctr' | 'video';

export function CreativesTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [chartMode, setChartMode] = useState<CreativeChartMode>('roas');

  const query = useCreatives(
    platform,
    filters,
    typeFilter === 'ALL' ? undefined : typeFilter,
  );

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);

  const chartData = useMemo(
    () =>
      items.slice(0, 12).map((c) => ({
        name: c.name.length > 18 ? `${c.name.slice(0, 17)}…` : c.name,
        roas: Number(c.metrics.roas.toFixed(2)),
        spend: microsToChartNumber(c.metrics.costMicros),
        ctrPct: Number((c.metrics.ctr * 100).toFixed(2)),
        hookPct: c.videoFunnel ? Number((c.videoFunnel.hookRate * 100).toFixed(1)) : 0,
        holdPct: c.videoFunnel ? Number((c.videoFunnel.holdRate * 100).toFixed(1)) : 0,
      })),
    [items],
  );

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground">
          Showing {items.length} creative assets
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-8 w-[180px] text-xs">
            <SelectValue placeholder="All creative types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All types</SelectItem>
            <SelectItem value="VIDEO">Video</SelectItem>
            <SelectItem value="IMAGE">Image</SelectItem>
            <SelectItem value="CAROUSEL">Carousel</SelectItem>
            <SelectItem value="DYNAMIC_CATALOG">Dynamic Catalog</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {items.length > 0 && (
        <ChartCard
          title="Creative Performance Comparison"
          description="Compare ROAS, spend, CTR, and video Hook/Hold retention rates across Meta creatives"
          isLoading={query.isLoading && items.length === 0}
          isEmpty={chartData.length === 0}
          heightClassName="h-[250px]"
          actions={
            <Select value={chartMode} onValueChange={(v) => setChartMode(v as CreativeChartMode)}>
              <SelectTrigger className="h-8 w-[165px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="roas">ROAS</SelectItem>
                <SelectItem value="cost">Ad Spend</SelectItem>
                <SelectItem value="ctr">CTR %</SelectItem>
                <SelectItem value="video">Video Hook &amp; Hold %</SelectItem>
              </SelectContent>
            </Select>
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <RechartsTooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {chartMode === 'roas' && (
                <Bar dataKey="roas" name="ROAS (x)" fill="#A855F7" radius={[3, 3, 0, 0]} />
              )}
              {chartMode === 'cost' && (
                <Bar dataKey="spend" name="Spend" fill="#6366F1" radius={[3, 3, 0, 0]} />
              )}
              {chartMode === 'ctr' && (
                <Bar dataKey="ctrPct" name="CTR (%)" fill="#10B981" radius={[3, 3, 0, 0]} />
              )}
              {chartMode === 'video' && (
                <>
                  <Bar dataKey="hookPct" name="Hook Rate (%)" fill="#A855F7" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="holdPct" name="Hold Rate (%)" fill="#06B6D4" radius={[3, 3, 0, 0]} />
                </>
              )}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {query.isLoading && items.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-64 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No creatives found"
          description="Try clearing the creative type filter or expanding your date range."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((creative) => (
            <Card key={creative.creativeId} className="flex flex-col justify-between overflow-hidden">
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-1">{creative.name}</CardTitle>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">
                    {creative.type}
                  </Badge>
                </div>

                <div className="flex h-28 items-center justify-center rounded-md border border-border bg-muted/40">
                  {creative.videoFunnel ? (
                    <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                      <Film className="h-6 w-6 text-purple-400" />
                      <span>Video Creative · {creative.adCount} ads</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                      <ImageIcon className="h-6 w-6 text-purple-400" />
                      <span>{creative.adCount} active placements</span>
                    </div>
                  )}
                </div>

                {creative.headline && (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {creative.headline}
                  </p>
                )}
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <div className="space-y-2 rounded-md border border-border bg-muted/20 p-2.5 tabular-nums">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[10px] text-muted-foreground">Spend</div>
                      <div className="font-medium">
                        <MoneyCell
                          micros={creative.metrics.costMicros}
                          currency={creative.currency}
                          compact
                        />
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">Conv. Val</div>
                      <div className="font-medium">
                        <MoneyCell
                          micros={creative.metrics.conversionValueMicros}
                          currency={creative.currency}
                          compact
                        />
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">ROAS</div>
                      <div className="font-semibold text-foreground">
                        {fmtRoas(creative.metrics.roas)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">CTR</div>
                      <div className="font-medium">{fmtPct(creative.metrics.ctr)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">CPC</div>
                      <div className="font-medium">
                        <MoneyCell micros={creative.metrics.cpcMicros} currency={creative.currency} />
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">CPM</div>
                      <div className="font-medium">
                        <MoneyCell micros={creative.metrics.cpmMicros} currency={creative.currency} />
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                    Conv: <strong className="font-medium text-foreground">{fmtDecimal(creative.metrics.conversions)}</strong> · Freq:{' '}
                    <strong className="font-medium text-foreground">
                      {creative.metrics.frequency !== null
                        ? creative.metrics.frequency.toFixed(2)
                        : '—'}
                    </strong>
                  </div>
                </div>

                {creative.videoFunnel && (
                  <div className="space-y-1.5 rounded-md border border-border p-2.5 text-[11px]">
                    <div className="flex items-center justify-between font-medium">
                      <span>Video Retention</span>
                      <span className="tabular-nums text-purple-400">
                        Hook {fmtPct(creative.videoFunnel.hookRate, 1)} · Hold{' '}
                        {fmtPct(creative.videoFunnel.holdRate, 1)}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1 text-center tabular-nums text-muted-foreground">
                      <div>
                        <div className="text-[10px]">Video starts</div>
                        <div className="font-medium text-foreground">
                          {fmtInt(creative.videoFunnel.views3s)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px]">25%</div>
                        <div>{fmtInt(creative.videoFunnel.p25)}</div>
                      </div>
                      <div>
                        <div className="text-[10px]">50%</div>
                        <div>{fmtInt(creative.videoFunnel.p50)}</div>
                      </div>
                      <div>
                        <div className="text-[10px]">75%</div>
                        <div>{fmtInt(creative.videoFunnel.p75)}</div>
                      </div>
                      <div>
                        <div className="text-[10px]">ThruPlay</div>
                        <div className="font-medium text-foreground">
                          {fmtInt(creative.videoFunnel.thruPlays)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {query.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage ? 'Loading more…' : 'Load more creatives'}
          </Button>
        </div>
      )}
    </div>
  );
}
