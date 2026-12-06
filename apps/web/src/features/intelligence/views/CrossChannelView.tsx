import type { CrossChannelResponse } from '@adpilot/shared';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import {
  ChartCard,
  DataTable,
  ErrorState,
  KpiCard,
  KpiGrid,
  MoneyCell,
  PageShell,
  PlatformBadge,
  SectionCard,
  SignedMoneyCell,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge, Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import {
  fmtDecimal,
  fmtInt,
  fmtMoneyCompact,
  fmtPctDirect,
  fmtRoas,
} from '@/shared/utils/format';
import { BudgetForecastCard } from '../components/BudgetForecastCard';
import { BudgetSimulatorCard } from '../components/BudgetSimulatorCard';
import { CohortsTab } from '../components/CohortsTab';
import { ProductsProfitabilityTab } from '../components/ProductsProfitabilityTab';
import { useCrossChannel } from '../queries';

type CrossChannelTabId = 'summary' | 'forecast' | 'cohorts' | 'sku-ads';

function parseCrossTab(raw: string | null): CrossChannelTabId {
  if (raw === 'forecast' || raw === 'cohorts' || raw === 'sku-ads') {
    return raw;
  }
  return 'summary';
}

type MarginalRow = CrossChannelResponse['marginal'][number];

export function CrossChannelView(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseCrossTab(searchParams.get('tab'));

  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const query = useCrossChannel(filters);
  const data = query.data;

  const mixChartData = useMemo(
    () =>
      data?.channelMix.map((row) => ({
        platform: getPlatformConfig(row.platform).label,
        spendSharePct: Number(row.spendSharePct.toFixed(1)),
        revenueSharePct: Number(row.revenueSharePct.toFixed(1)),
      })) ?? [],
    [data],
  );

  const marginalColumns = useMemo<DataTableColumn<MarginalRow>[]>(
    () => [
      {
        id: 'name',
        header: 'Campaign',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <PlatformBadge platform={row.original.platform} />
            <span className="font-medium text-foreground">{row.original.name}</span>
          </div>
        ),
      },
      {
        id: 'averageRoas',
        header: 'Average ROAS',
        align: 'right',
        cell: ({ row }) => fmtRoas(row.original.averageRoas),
      },
      {
        id: 'marginalRoas',
        header: 'Marginal ROAS',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-semibold text-primary">
            {fmtRoas(row.original.marginalRoas)}
          </span>
        ),
      },
      {
        id: 'r2',
        header: 'Curve Fit (R²)',
        align: 'right',
        cell: ({ row }) => row.original.curveFit.r2.toFixed(2),
      },
    ],
    [],
  );

  return (
    <PageShell
      title="Cross-Channel Intelligence"
      description="Blended MER, P&L waterfall, budget pacing/VAT forecasts, customer cohorts, and SKU ad profitability."
      hidePlatformFilter={activeTab !== 'forecast'}
      hideCompareFilter
    >
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="summary">Blended P&amp;L &amp; Simulator</TabsTrigger>
          <TabsTrigger value="forecast">Budget Forecast &amp; VAT</TabsTrigger>
          <TabsTrigger value="cohorts">Customer Cohorts &amp; LTV</TabsTrigger>
          <TabsTrigger value="sku-ads">SKU Ad Profitability</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="space-y-6">
          {query.isError ? (
            <ErrorState
              error={query.error}
              onRetry={() => void query.refetch()}
              title="Unable to load cross-channel analytics"
            />
          ) : (
            <>
          <KpiGrid columns={5}>
            <KpiCard
              label="Blended Revenue"
              loading={query.isLoading && !data}
              value={data ? fmtMoneyCompact(data.blended.revenueMicros, data.currency) : '—'}
            />
            <KpiCard
              label="Blended Ad Spend"
              metric="costMicros"
              loading={query.isLoading && !data}
              value={data ? fmtMoneyCompact(data.blended.spendMicros, data.currency) : '—'}
            />
            <KpiCard
              metric="mer"
              loading={query.isLoading && !data}
              value={data ? fmtRoas(data.blended.mer) : '—'}
            />
            <KpiCard
              label="New Customers"
              loading={query.isLoading && !data}
              value={data ? fmtInt(data.blended.newCustomers) : '—'}
            />
            <KpiCard
              metric="ncacMicros"
              loading={query.isLoading && !data}
              value={data ? fmtMoneyCompact(data.blended.ncacMicros, data.currency) : '—'}
            />
          </KpiGrid>

          {data && (
            <SectionCard
              title="Unit Economics & Business P&L Waterfall"
              description="Reconciles storefront sales and costs with ad spend. Paid filters include orders with a matching touchpoint."
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-[11px] font-normal">
                    {fmtInt(data.unitEconomics.validOrders)} valid ·{' '}
                    {fmtInt(data.unitEconomics.cancelledOrders)} cancelled ·{' '}
                    {fmtInt(data.unitEconomics.refundedOrders)} refunded (
                    {fmtPctDirect(data.unitEconomics.cancellationRatePct, 1)})
                  </Badge>
                  {data.unitEconomics.hasEstimatedCogs && (
                    <Badge
                      variant="secondary"
                      className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-400"
                    >
                      Includes estimated COGS
                    </Badge>
                  )}
                </div>
              }
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="divide-y divide-border rounded-lg border border-border bg-muted/20 text-xs lg:col-span-2">
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">Gross Storefront Revenue</span>
                    <MoneyCell micros={data.unitEconomics.grossRevenueMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(-) Discounts</span>
                    <MoneyCell micros={data.unitEconomics.discountMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(+) Shipping Charged to Customer</span>
                    <MoneyCell micros={data.unitEconomics.shippingChargedMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(-) Refunded Orders</span>
                    <MoneyCell micros={data.unitEconomics.refundedMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between bg-muted/40 px-4 py-2.5 font-medium">
                    <span>= Recognized Net Revenue</span>
                    <MoneyCell micros={data.unitEconomics.netRevenueMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(-) Cost of Goods Sold (COGS)</span>
                    <MoneyCell micros={data.unitEconomics.cogsMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(-) Outbound Shipping Cost</span>
                    <MoneyCell micros={data.unitEconomics.shippingCostMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(-) Payment Gateway Fees</span>
                    <MoneyCell micros={data.unitEconomics.paymentFeeMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between bg-muted/40 px-4 py-2.5 font-semibold">
                    <span>= Gross Profit (Before Ads)</span>
                    <SignedMoneyCell micros={data.unitEconomics.grossProfitMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">(-) Total Ad Spend (Google + Meta)</span>
                    <MoneyCell micros={data.unitEconomics.adSpendMicros} currency={data.currency} />
                  </div>
                  <div className="flex items-center justify-between bg-card px-4 py-3 text-sm font-semibold">
                    <span>= Net Contribution Profit</span>
                    <SignedMoneyCell micros={data.unitEconomics.netProfitMicros} currency={data.currency} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 content-start">
                  <KpiCard
                    metric="aovMicros"
                    value={fmtMoneyCompact(data.unitEconomics.aovMicros, data.currency)}
                    subValue={`${fmtInt(data.unitEconomics.validOrders)} valid orders`}
                  />
                  <KpiCard
                    metric="poas"
                    value={fmtRoas(data.unitEconomics.poas)}
                    subValue={`MER ${fmtRoas(data.unitEconomics.mer)}`}
                  />
                  <KpiCard
                    metric="grossMarginPct"
                    value={fmtPctDirect(data.unitEconomics.grossMarginPct, 1)}
                  />
                  <KpiCard
                    metric="netMarginPct"
                    value={fmtPctDirect(data.unitEconomics.netMarginPct, 1)}
                  />
                </div>
              </div>
            </SectionCard>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ChartCard
              title="Spend Share vs. Revenue Share"
              description="Channel contribution mix across active platforms"
              isLoading={query.isLoading && !data}
              isEmpty={!data || data.channelMix.length === 0}
              heightClassName="h-[260px]"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mixChartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="hsl(var(--border))"
                    vertical={false}
                  />
                  <XAxis dataKey="platform" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis unit="%" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <RechartsTooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="spendSharePct" name="Spend Share %" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="revenueSharePct" name="Revenue Share %" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            {data && (
              <SectionCard
                title="Platform Claimed vs. Actual Orders"
                description="Detects double-counting across Google & Meta attribution windows"
              >
                <div className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-muted/20 p-4 text-center">
                  <div>
                    <div className="text-[11px] text-muted-foreground">Platform Claimed</div>
                    <div className="mt-1 text-xl font-semibold tabular-nums">
                      {fmtDecimal(data.platformClaimed.conversions, 1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Actual Orders</div>
                    <div className="mt-1 text-xl font-semibold tabular-nums text-emerald-500">
                      {fmtInt(data.platformClaimed.actualOrders)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Over-Claim</div>
                    <div className="mt-1 text-xl font-semibold tabular-nums text-amber-500">
                      {fmtPctDirect(data.platformClaimed.overClaimPct)}
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="text-xs font-semibold text-muted-foreground">
                    Attribution Discrepancies
                  </div>
                  {data.discrepancies.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs text-muted-foreground">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      <span>No tracking or double-claim anomalies in this range.</span>
                    </div>
                  ) : (
                    data.discrepancies.map((d, idx) => (
                      <div
                        key={`${d.date}-${idx}`}
                        className="flex items-start justify-between gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <div>
                            <div className="font-medium text-foreground">
                              {d.date} · {d.orders} orders affected
                            </div>
                            <div className="text-muted-foreground">{d.note}</div>
                          </div>
                        </div>
                        <StatusBadge status={d.type} />
                      </div>
                    ))
                  )}
                </div>
              </SectionCard>
            )}
          </div>

          <SectionCard
            title="Marginal vs. Average ROAS"
            description="Identifies where the next dollar of ad spend produces the highest return"
          >
            <DataTable
              columns={marginalColumns}
              data={data?.marginal ?? []}
              isLoading={query.isLoading && !data}
            />
          </SectionCard>

              <BudgetSimulatorCard />
            </>
          )}
        </TabsContent>

        <TabsContent value="forecast">
          <BudgetForecastCard platform={filters.platform} accountId={filters.accountId} />
        </TabsContent>

        <TabsContent value="cohorts">
          <CohortsTab />
        </TabsContent>

        <TabsContent value="sku-ads">
          <ProductsProfitabilityTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
