import {
  AdPerformanceEntityParams,
  AdPerformanceMetrics,
  AdPerformanceResponse,
  AttributionQuery,
  AttributionResponse,
  AuctionInsightsResponse,
  BaseAnalyticsFilter,
  BreakdownAnalyticsQuery,
  BreakdownResponse,
  BreakdownType,
  BudgetForecastQuery,
  BudgetForecastResponse,
  BudgetSimulatorRequest,
  BudgetSimulatorResponse,
  CampaignsAnalyticsQuery,
  CampaignsAnalyticsResponse,
  CampaignTableRow,
  CohortLtvQuery,
  CohortLtvResponse,
  CohortRetentionRow,
  CreativeFatigueItem,
  CreativeFatigueQuery,
  CreativeFatigueResponse,
  CreativesAnalyticsQuery,
  CreativesAnalyticsResponse,
  CrossChannelResponse,
  EntityType,
  MovingAveragesWindow,
  OverviewResponse,
  parseMicros,
  Platform,
  ProductProfitabilityItem,
  ProductProfitabilityQuery,
  ProductsProfitabilityResponse,
  QualityScoreResponse,
  SearchTermsAnalyticsQuery,
  SearchTermsResponse,
  TimeseriesQuery,
  TimeseriesResponse,
  TruePerformanceMetrics,
  UnitEconomicsSummary,
} from '@adpilot/shared';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { AdAccount, CreativeType, MetricDaily, Order } from '@prisma/client';
import { supportsBreakdownType, supportsCapability } from '../../adapters/platform-capabilities';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import {
  addDaysUtc,
  enumerateDatesUtc,
  formatIsoDateInTz,
  formatIsoDateUtc,
  getUtcBoundsForLocalDateRange,
} from '../../common/dates/date.utils';
import { CurrencyMismatchError, NotFoundError, NotSupportedError } from '../../common/errors/adpilot.error';
import {
  applyVatMicros,
  classifySampleConfidence,
  compareBigIntDesc,
  computeAovMicros,
  computeBigIntDeltaPct,
  computeBreakEvenCpaMicros,
  computeBreakEvenRoas,
  computeCpaMicros,
  computeCpcMicros,
  computeCpmMicros,
  computeCtr,
  computeDeltaPct,
  computeGrossProfitMicros,
  computeLinearSlope,
  computeMarginPct,
  computeMovingAverages,
  computeNetProfitMicros,
  computePoas,
  computeRoas,
  convertMicrosFx,
  fitDiminishingReturnsCurve,
  roundTo,
  suggestNegativeKeyword,
} from './analytics.math';
import { AnalyticsRepository, MetricScopeFilter } from './analytics.repository';

interface AggregatedMetric {
  costMicros: bigint;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValueMicros: bigint;
  reach: number;
  reachRowCount: number;
  freqWeightedSum: number;
  freqWeight: number;
  isWeightedSum: number;
  lostBudgetWeightedSum: number;
  lostRankWeightedSum: number;
  isWeight: number;
  videoViews3s: number;
  thruPlays: number;
  videoP25: number;
  videoP50: number;
  videoP75: number;
  videoP100: number;
  hasMeta: boolean;
  hasGoogle: boolean;
}

function createEmptyAgg(): AggregatedMetric {
  return {
    costMicros: 0n,
    impressions: 0,
    clicks: 0,
    conversions: 0,
    conversionValueMicros: 0n,
    reach: 0,
    reachRowCount: 0,
    freqWeightedSum: 0,
    freqWeight: 0,
    isWeightedSum: 0,
    lostBudgetWeightedSum: 0,
    lostRankWeightedSum: 0,
    isWeight: 0,
    videoViews3s: 0,
    thruPlays: 0,
    videoP25: 0,
    videoP50: 0,
    videoP75: 0,
    videoP100: 0,
    hasMeta: false,
    hasGoogle: false,
  };
}

function accumulateMetric(
  agg: AggregatedMetric,
  row: MetricDaily,
  toWorkspace: (amount: bigint, srcCurrency?: string) => bigint = (v) => v,
): void {
  agg.costMicros += toWorkspace(row.costMicros, row.currency);
  agg.impressions += row.impressions;
  agg.clicks += row.clicks;
  agg.conversions += Number(row.conversions);
  agg.conversionValueMicros += toWorkspace(row.conversionValueMicros, row.currency);

  agg.videoViews3s += row.videoViews3s ?? 0;
  agg.thruPlays += row.thruPlays ?? 0;
  agg.videoP25 += row.videoP25 ?? 0;
  agg.videoP50 += row.videoP50 ?? 0;
  agg.videoP75 += row.videoP75 ?? 0;
  agg.videoP100 += row.videoP100 ?? 0;

  if (row.platform === 'META') {
    agg.hasMeta = true;
    if (row.reach !== null && row.reach !== undefined) {
      agg.reach += row.reach;
      agg.reachRowCount += 1;
    }
    if (row.frequency !== null && row.impressions > 0) {
      agg.freqWeightedSum += Number(row.frequency) * row.impressions;
      agg.freqWeight += row.impressions;
    }
  } else if (row.platform === 'GOOGLE') {
    agg.hasGoogle = true;
    if (row.impressionShare !== null && row.impressions > 0) {
      agg.isWeightedSum += Number(row.impressionShare) * row.impressions;
      agg.lostBudgetWeightedSum += Number(row.lostIsBudget ?? 0) * row.impressions;
      agg.lostRankWeightedSum += Number(row.lostIsRank ?? 0) * row.impressions;
      agg.isWeight += row.impressions;
    }
  }
}

function daysInclusive(from: string, to: string): number {
  const startMs = new Date(`${from}T00:00:00.000Z`).getTime();
  const endMs = new Date(`${to}T00:00:00.000Z`).getTime();
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
}

function monthDiff(fromYm: string, toYm: string): number {
  const [fy, fm] = fromYm.split('-').map((v) => Number.parseInt(v, 10));
  const [ty, tm] = toYm.split('-').map((v) => Number.parseInt(v, 10));
  return ((ty ?? 0) - (fy ?? 0)) * 12 + ((tm ?? 0) - (fm ?? 0));
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const total =
    Number.parseInt(yStr ?? '2026', 10) * 12 + (Number.parseInt(mStr ?? '1', 10) - 1) + deltaMonths;
  const year = Math.floor(total / 12);
  const month = (((total % 12) + 12) % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

function buildTrueMetrics(
  agg: AggregatedMetric,
  attributed: { validOrders: number; revenueMicros: bigint; grossProfitMicros: bigint },
): TruePerformanceMetrics {
  const grossMarginPct = computeMarginPct(attributed.grossProfitMicros, attributed.revenueMicros);
  const aovMicros = computeAovMicros(attributed.revenueMicros, attributed.validOrders);
  const breakEvenRoas = attributed.validOrders > 0 ? computeBreakEvenRoas(grossMarginPct) : null;
  const breakEvenCpaMicros =
    attributed.validOrders > 0 ? computeBreakEvenCpaMicros(aovMicros, grossMarginPct) : 0n;
  const platformOverClaimPct =
    attributed.validOrders > 0
      ? roundTo(((agg.conversions - attributed.validOrders) / attributed.validOrders) * 100, 1)
      : null;

  return {
    validOrders: attributed.validOrders,
    trueRevenueMicros: attributed.revenueMicros.toString(),
    trueGrossProfitMicros: attributed.grossProfitMicros.toString(),
    trueRoas: computeRoas(attributed.revenueMicros, agg.costMicros),
    truePoas: computePoas(attributed.grossProfitMicros, agg.costMicros),
    trueCpaMicros: computeCpaMicros(agg.costMicros, attributed.validOrders).toString(),
    breakEvenRoas,
    breakEvenCpaMicros: breakEvenCpaMicros.toString(),
    platformOverClaimPct,
    sampleConfidence: classifySampleConfidence(agg.clicks, attributed.validOrders),
  };
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly repo: AnalyticsRepository,
    @Optional() @Inject(APP_ENV_CONFIG) private readonly envConfig?: AppEnvConfig,
  ) {}

  private async resolvePeriod(
    filter: BaseAnalyticsFilter,
    entityType?: EntityType,
    entityId?: string,
  ): Promise<{
    from: string;
    to: string;
    prevFrom: string;
    prevTo: string;
  }> {
    let to = filter.to;
    if (!to) {
      const latest = await this.repo.findLatestMetricDate(filter, entityType, entityId);
      to = latest ? formatIsoDateUtc(latest) : addDaysUtc(formatIsoDateUtc(new Date()), -1);
    }
    const from = filter.from ?? addDaysUtc(to, -29);
    const len = daysInclusive(from, to);
    const prevTo = addDaysUtc(from, -1);
    const prevFrom = addDaysUtc(prevTo, -(len - 1));
    return { from, to, prevFrom, prevTo };
  }

  private resolveReportingTimezone(accounts: readonly AdAccount[]): string {
    const tzs = new Set(accounts.map((a) => a.timezone.trim()).filter((tz) => tz.length > 0));
    if (tzs.size === 1) {
      return tzs.values().next().value!;
    }
    return this.envConfig?.WORKSPACE_TIMEZONE ?? 'Asia/Dhaka';
  }

  private async resolveCurrencyAndFx(
    filter: MetricScopeFilter,
    extraCurrencies: readonly string[] = [],
    preloadedAccounts?: readonly AdAccount[],
  ): Promise<{
    currency: string;
    accountCurrencyById: Map<string, string>;
    toWorkspace: (amountMicros: bigint, srcCurrency?: string) => bigint;
  }> {
    const accounts = preloadedAccounts ?? (await this.repo.findAccounts(filter));
    const accountCurrencyById = new Map(accounts.map((a) => [a.id, a.currency]));
    const currencies = new Set<string>([...accounts.map((a) => a.currency), ...extraCurrencies]);

    if (currencies.size <= 1) {
      const single =
        currencies.values().next().value ?? this.envConfig?.WORKSPACE_CURRENCY ?? 'USD';
      return {
        currency: single,
        accountCurrencyById,
        toWorkspace: (amountMicros) => amountMicros,
      };
    }

    const targetCurrency = this.envConfig?.WORKSPACE_CURRENCY ?? 'USD';
    const rates = await this.repo.findExchangeRates();
    const rateMap = new Map<string, bigint>();
    for (const r of rates) {
      rateMap.set(`${r.fromCurrency}->${r.toCurrency}`, r.rateMicros);
    }

    const factorByCurrency = new Map<string, bigint>();
    const missing: string[] = [];
    for (const cur of currencies) {
      if (cur === targetCurrency) {
        factorByCurrency.set(cur, 1_000_000n);
        continue;
      }
      const direct = rateMap.get(`${cur}->${targetCurrency}`);
      if (direct && direct > 0n) {
        factorByCurrency.set(cur, direct);
        continue;
      }
      const reverse = rateMap.get(`${targetCurrency}->${cur}`);
      if (reverse && reverse > 0n) {
        factorByCurrency.set(cur, (1_000_000n * 1_000_000n) / reverse);
        continue;
      }
      missing.push(cur);
    }

    if (missing.length > 0) {
      throw new CurrencyMismatchError(
        `Cannot aggregate across multiple currencies without exchange rates to ${targetCurrency}: ${missing.join(', ')}.`,
        { currencies: Array.from(currencies), targetCurrency, missing },
      );
    }

    return {
      currency: targetCurrency,
      accountCurrencyById,
      toWorkspace: (amountMicros: bigint, srcCurrency?: string) => {
        if (!srcCurrency || srcCurrency === targetCurrency) return amountMicros;
        return convertMicrosFx(amountMicros, factorByCurrency.get(srcCurrency) ?? 1_000_000n);
      },
    };
  }

  private async buildPairConverter(
    currencies: Iterable<string>,
  ): Promise<(amountMicros: bigint, fromCurrency: string, toCurrency: string) => bigint> {
    const distinct = new Set(Array.from(currencies).filter((c) => c.length > 0));
    if (distinct.size <= 1) {
      return (amountMicros) => amountMicros;
    }

    const rates = await this.repo.findExchangeRates();
    const rateMap = new Map<string, bigint>();
    for (const r of rates) {
      rateMap.set(`${r.fromCurrency}->${r.toCurrency}`, r.rateMicros);
    }

    const getFactor = (fromCurrency: string, toCurrency: string): bigint | null => {
      if (fromCurrency === toCurrency) return 1_000_000n;
      const direct = rateMap.get(`${fromCurrency}->${toCurrency}`);
      if (direct && direct > 0n) return direct;
      const reverse = rateMap.get(`${toCurrency}->${fromCurrency}`);
      if (reverse && reverse > 0n) return (1_000_000n * 1_000_000n) / reverse;
      return null;
    };

    const workspaceCur = this.envConfig?.WORKSPACE_CURRENCY ?? 'USD';
    return (amountMicros: bigint, fromCurrency: string, toCurrency: string): bigint => {
      if (amountMicros === 0n || fromCurrency === toCurrency) return amountMicros;
      const directFactor = getFactor(fromCurrency, toCurrency);
      if (directFactor !== null) return convertMicrosFx(amountMicros, directFactor);

      const toWs = getFactor(fromCurrency, workspaceCur);
      const fromWs = getFactor(workspaceCur, toCurrency);
      if (toWs !== null && fromWs !== null) {
        return convertMicrosFx(convertMicrosFx(amountMicros, toWs), fromWs);
      }

      throw new CurrencyMismatchError(
        `Cannot convert ${fromCurrency} to ${toCurrency} without a configured exchange rate.`,
        { fromCurrency, toCurrency },
      );
    };
  }

  private computeUnitEconomics(
    orders: readonly Order[],
    adSpendMicros: bigint,
    toWorkspace: (amountMicros: bigint, srcCurrency?: string) => bigint,
  ): UnitEconomicsSummary {
    let validOrders = 0;
    let cancelledOrders = 0;
    let refundedOrders = 0;
    let grossRevenueMicros = 0n;
    let discountMicros = 0n;
    let shippingChargedMicros = 0n;
    let refundedMicros = 0n;
    let netRevenueMicros = 0n;
    let cogsMicros = 0n;
    let shippingCostMicros = 0n;
    let paymentFeeMicros = 0n;
    let newCustomers = 0;
    let hasEstimatedCogs = false;

    for (const o of orders) {
      const fx = (val: bigint) => toWorkspace(val, o.currency);
      if (o.status === 'CANCELLED' || o.status === 'FAILED') {
        cancelledOrders += 1;
        continue;
      }
      if (o.status === 'REFUNDED') {
        refundedOrders += 1;
        const orderGross =
          o.grossRevenueMicros > 0n
            ? o.grossRevenueMicros
            : o.revenueMicros + o.discountMicros + o.refundedMicros;
        grossRevenueMicros += fx(orderGross);
        discountMicros += fx(o.discountMicros);
        shippingChargedMicros += fx(o.shippingChargedMicros);
        refundedMicros += fx(o.refundedMicros);
        continue;
      }

      // COMPLETED or PROCESSING -> recognized order
      validOrders += 1;
      const orderGross =
        o.grossRevenueMicros > 0n ? o.grossRevenueMicros : o.revenueMicros + o.discountMicros;
      grossRevenueMicros += fx(orderGross);
      discountMicros += fx(o.discountMicros);
      shippingChargedMicros += fx(o.shippingChargedMicros);
      refundedMicros += fx(o.refundedMicros);
      netRevenueMicros += fx(o.revenueMicros);
      cogsMicros += fx(o.cogsMicros);
      shippingCostMicros += fx(o.shippingCostMicros);
      paymentFeeMicros += fx(o.paymentFeeMicros);
      if (o.isNewCustomer) newCustomers += 1;
      if (o.isEstimatedCogs) hasEstimatedCogs = true;
    }

    const totalPlacedOrders = orders.length;
    const cancellationRatePct =
      totalPlacedOrders > 0
        ? roundTo(((cancelledOrders + refundedOrders) / totalPlacedOrders) * 100, 1)
        : 0;

    const grossProfitMicros = computeGrossProfitMicros(
      netRevenueMicros,
      cogsMicros,
      shippingCostMicros,
      paymentFeeMicros,
    );
    const netProfitMicros = computeNetProfitMicros(grossProfitMicros, adSpendMicros);
    const aovMicros = computeAovMicros(netRevenueMicros, validOrders);
    const grossMarginPct = computeMarginPct(grossProfitMicros, netRevenueMicros);
    const netMarginPct = computeMarginPct(netProfitMicros, netRevenueMicros);
    const mer = computeRoas(netRevenueMicros, adSpendMicros);
    const poas = computePoas(grossProfitMicros, adSpendMicros);
    const ncacMicros = newCustomers > 0 ? adSpendMicros / BigInt(newCustomers) : 0n;

    return {
      validOrders,
      cancelledOrders,
      refundedOrders,
      cancellationRatePct,
      grossRevenueMicros: grossRevenueMicros.toString(),
      discountMicros: discountMicros.toString(),
      shippingChargedMicros: shippingChargedMicros.toString(),
      refundedMicros: refundedMicros.toString(),
      netRevenueMicros: netRevenueMicros.toString(),
      cogsMicros: cogsMicros.toString(),
      shippingCostMicros: shippingCostMicros.toString(),
      paymentFeeMicros: paymentFeeMicros.toString(),
      grossProfitMicros: grossProfitMicros.toString(),
      adSpendMicros: adSpendMicros.toString(),
      netProfitMicros: netProfitMicros.toString(),
      aovMicros: aovMicros.toString(),
      grossMarginPct,
      netMarginPct,
      mer,
      poas,
      newCustomers,
      ncacMicros: ncacMicros.toString(),
      hasEstimatedCogs,
    };
  }

  async getOverview(query: BaseAnalyticsFilter): Promise<OverviewResponse> {
    const [{ from, to, prevFrom, prevTo }, accounts] = await Promise.all([
      this.resolvePeriod(query),
      this.repo.findAccounts(query),
    ]);
    const reportingTimezone = this.resolveReportingTimezone(accounts);
    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(from, to, reportingTimezone);

    const overviewGrain: EntityType = query.adGroupId ? 'AD_GROUP' : 'CAMPAIGN';
    const [currentRows, prevRows, campaigns, scopedAds, alerts, rangeOrders] = await Promise.all([
      this.repo.findMetricDailyRows({ filter: query, entityType: overviewGrain, from, to }),
      query.compareTo === 'previous'
        ? this.repo.findMetricDailyRows({
            filter: query,
            entityType: overviewGrain,
            from: prevFrom,
            to: prevTo,
          })
        : Promise.resolve([]),
      this.repo.findCampaigns(query),
      query.adGroupId ? this.repo.findAds(query) : Promise.resolve([]),
      this.repo.countOpenAlerts(),
      this.repo.findOrdersWithTouchpoints(startUtc, endUtc),
    ]);

    const scopedCampaignIds = new Set(campaigns.map((campaign) => campaign.id));
    const scopedAdIds = new Set(scopedAds.map((ad) => ad.id));
    const hasEntityScope = Boolean(
      query.platform || query.accountId || query.campaignId || query.adGroupId,
    );
    const orders = hasEntityScope
      ? rangeOrders.filter((order) => order.touchpoints.some((touch) =>
          (!query.platform || touch.platform === query.platform) &&
          (!query.adGroupId || (touch.adId !== null && scopedAdIds.has(touch.adId))) &&
          (!(query.accountId || query.campaignId) || (touch.campaignId !== null && scopedCampaignIds.has(touch.campaignId))),
        ))
      : rangeOrders;
    const orderCurrencies = Array.from(new Set(orders.map((o) => o.currency)));
    const { currency, accountCurrencyById, toWorkspace } = await this.resolveCurrencyAndFx(
      query,
      orderCurrencies,
      accounts,
    );

    const totals = createEmptyAgg();
    const byPlatformMap = new Map<Platform, AggregatedMetric>();
    const byDateCost = new Map<string, bigint>();
    const byDateConv = new Map<string, number>();
    const byCampaign = new Map<string, AggregatedMetric>();

    for (const row of currentRows) {
      accumulateMetric(totals, row, toWorkspace);

      const platAgg = byPlatformMap.get(row.platform) ?? createEmptyAgg();
      accumulateMetric(platAgg, row, toWorkspace);
      byPlatformMap.set(row.platform, platAgg);

      const dateStr = formatIsoDateUtc(row.date);
      byDateCost.set(dateStr, (byDateCost.get(dateStr) ?? 0n) + toWorkspace(row.costMicros, row.currency));
      byDateConv.set(dateStr, (byDateConv.get(dateStr) ?? 0) + Number(row.conversions));

      const cmpAgg = byCampaign.get(row.entityId) ?? createEmptyAgg();
      accumulateMetric(cmpAgg, row, toWorkspace);
      byCampaign.set(row.entityId, cmpAgg);
    }

    const prevTotals = createEmptyAgg();
    for (const row of prevRows) {
      accumulateMetric(prevTotals, row, toWorkspace);
    }

    const curRoas = computeRoas(totals.conversionValueMicros, totals.costMicros);
    const prevRoas = computeRoas(prevTotals.conversionValueMicros, prevTotals.costMicros);

    const sortedDates = Array.from(byDateCost.keys()).sort();
    const periodDays = daysInclusive(from, to);

    // Monthly budget pacing based on active campaign daily budgets * 30 days
    const totalDailyBudgetMicros = campaigns
      .filter((c) => c.status === 'ACTIVE')
      .reduce(
        (sum, c) => sum + toWorkspace(c.dailyBudgetMicros ?? 0n, accountCurrencyById.get(c.accountId)),
        0n,
      );
    const monthBudgetMicros = totalDailyBudgetMicros * 30n;
    const expectedMicros = (monthBudgetMicros * BigInt(Math.min(30, periodDays))) / 30n;
    const pacingRatio =
      expectedMicros > 0n ? Number(totals.costMicros) / Number(expectedMicros) : 1;
    const pacingStatus: 'UNDER' | 'ON_TRACK' | 'OVER' =
      pacingRatio < 0.9 ? 'UNDER' : pacingRatio > 1.1 ? 'OVER' : 'ON_TRACK';

    const campaignList = campaigns
      .filter((c) => byCampaign.has(c.id))
      .map((c) => {
        const agg = byCampaign.get(c.id)!;
        return {
          campaignId: c.id,
          name: c.name,
          platform: c.platform,
          roas: computeRoas(agg.conversionValueMicros, agg.costMicros),
        };
      })
      .sort((a, b) => b.roas - a.roas);

    const byPlatform = (['GOOGLE', 'META'] as const)
      .filter((p) => byPlatformMap.has(p))
      .map((platform) => {
        const agg = byPlatformMap.get(platform)!;
        return {
          platform,
          costMicros: agg.costMicros.toString(),
          impressions: agg.impressions,
          clicks: agg.clicks,
          ctr: computeCtr(agg.clicks, agg.impressions),
          cpcMicros: computeCpcMicros(agg.costMicros, agg.clicks).toString(),
          cpmMicros: computeCpmMicros(agg.costMicros, agg.impressions).toString(),
          conversions: agg.conversions.toFixed(4),
          conversionValueMicros: agg.conversionValueMicros.toString(),
          roas: computeRoas(agg.conversionValueMicros, agg.costMicros),
          cpaMicros: computeCpaMicros(agg.costMicros, agg.conversions).toString(),
        };
      });

    const unitEconomics = this.computeUnitEconomics(orders, totals.costMicros, toWorkspace);

    return {
      period: { from, to },
      ...(query.compareTo === 'previous'
        ? {
            compareTo: { from: prevFrom, to: prevTo },
            deltaPct: {
              costMicros: computeBigIntDeltaPct(totals.costMicros, prevTotals.costMicros),
              clicks: computeDeltaPct(totals.clicks, prevTotals.clicks),
              conversions: computeDeltaPct(totals.conversions, prevTotals.conversions),
              roas: computeDeltaPct(curRoas, prevRoas),
            },
          }
        : {}),
      currency,
      totals: {
        costMicros: totals.costMicros.toString(),
        impressions: totals.impressions,
        clicks: totals.clicks,
        ctr: computeCtr(totals.clicks, totals.impressions),
        cpcMicros: computeCpcMicros(totals.costMicros, totals.clicks).toString(),
        cpmMicros: computeCpmMicros(totals.costMicros, totals.impressions).toString(),
        conversions: totals.conversions.toFixed(4),
        conversionValueMicros: totals.conversionValueMicros.toString(),
        roas: curRoas,
        cpaMicros: computeCpaMicros(totals.costMicros, totals.conversions).toString(),
      },
      unitEconomics,
      byPlatform,
      sparklines: {
        costMicros: sortedDates.map((date) => ({
          date,
          value: (byDateCost.get(date) ?? 0n).toString(),
        })),
        conversions: sortedDates.map((date) => ({
          date,
          value: (byDateConv.get(date) ?? 0).toFixed(4),
        })),
      },
      pacing: {
        monthBudgetMicros: monthBudgetMicros.toString(),
        spentMicros: totals.costMicros.toString(),
        expectedMicros: expectedMicros.toString(),
        status: pacingStatus,
      },
      topCampaigns: campaignList.slice(0, 5),
      bottomCampaigns: [...campaignList].reverse().slice(0, 5),
      alerts,
    };
  }

  async getAdPerformance(
    params: AdPerformanceEntityParams,
    filters: BaseAnalyticsFilter,
  ): Promise<AdPerformanceResponse> {
    const entity = await this.repo.findAdPerformanceEntity(params.type, params.id);
    const groupId = entity?.adGroup?.id ?? (params.type === 'AD_GROUP' ? params.id : undefined);
    if (
      !entity ||
      (filters.platform && filters.platform !== entity.platform) ||
      (filters.accountId && filters.accountId !== entity.accountId) ||
      (filters.campaignId && filters.campaignId !== entity.campaignId) ||
      (filters.adGroupId && filters.adGroupId !== groupId)
    ) {
      throw new NotFoundError('The requested ad or group was not found in this scope.');
    }

    const { timeseries, currentRows, prevRows, toWorkspace } = await this.loadTimeseries({
      ...filters,
      platform: entity.platform,
      accountId: entity.accountId,
      campaignId: entity.campaignId,
      entityId: entity.id,
      entityType: entity.type,
      groupBy: 'none',
    });

    const summarize = (rows: MetricDaily[]): AdPerformanceMetrics | null => {
      if (rows.length === 0) return null;
      const agg = createEmptyAgg();
      for (const row of rows) accumulateMetric(agg, row, toWorkspace);
      return {
        costMicros: agg.costMicros.toString(),
        impressions: agg.impressions,
        clicks: agg.clicks,
        conversions: agg.conversions.toFixed(4),
        conversionValueMicros: agg.conversionValueMicros.toString(),
        ctr: agg.impressions > 0 ? computeCtr(agg.clicks, agg.impressions) : null,
        cpcMicros: agg.clicks > 0 ? computeCpcMicros(agg.costMicros, agg.clicks).toString() : null,
        cpmMicros: agg.impressions > 0 ? computeCpmMicros(agg.costMicros, agg.impressions).toString() : null,
        roas: agg.costMicros > 0n ? computeRoas(agg.conversionValueMicros, agg.costMicros) : null,
        cpaMicros: agg.conversions > 0 ? computeCpaMicros(agg.costMicros, agg.conversions).toString() : null,
      };
    };

    return {
      ...timeseries,
      entity,
      totals: summarize(currentRows),
      previousTotals: summarize(prevRows),
    };
  }

  async getTimeseries(query: TimeseriesQuery): Promise<TimeseriesResponse> {
    const { timeseries } = await this.loadTimeseries(query);
    return timeseries;
  }

  private async loadTimeseries(query: TimeseriesQuery) {
    const entityType = query.entityType ??
      (query.adGroupId ? 'AD_GROUP' : 'CAMPAIGN');
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx(query);
    const { from, to, prevFrom, prevTo } = await this.resolvePeriod(query, entityType, query.entityId);

    const [currentRows, prevRows, annotations] = await Promise.all([
      this.repo.findMetricDailyRows({
        filter: query,
        entityType,
        from,
        to,
        entityId: query.entityId,
      }),
      query.compareTo === 'previous'
        ? this.repo.findMetricDailyRows({
            filter: query,
            entityType,
            from: prevFrom,
            to: prevTo,
            entityId: query.entityId,
          })
        : Promise.resolve([]),
      this.repo.findAnnotations(from, to, query.platform),
    ]);

    const buildSeries = (rows: MetricDaily[]) => {
      const grouped = new Map<string, { date: string; platform: Platform | null; agg: AggregatedMetric }>();
      for (const r of rows) {
        const date = formatIsoDateUtc(r.date);
        const plat: Platform | null = query.groupBy === 'platform' ? r.platform : null;
        const key = `${date}|${plat ?? 'ALL'}`;
        let bucket = grouped.get(key);
        if (!bucket) {
          bucket = { date, platform: plat, agg: createEmptyAgg() };
          grouped.set(key, bucket);
        }
        accumulateMetric(bucket.agg, r, toWorkspace);
      }

      return Array.from(grouped.values())
        .sort((a, b) => a.date.localeCompare(b.date) || (a.platform ?? '').localeCompare(b.platform ?? ''))
        .map(({ date, platform, agg }) => ({
          date,
          platform,
          costMicros: agg.costMicros.toString(),
          impressions: agg.impressions,
          clicks: agg.clicks,
          ctr: computeCtr(agg.clicks, agg.impressions),
          cpcMicros: computeCpcMicros(agg.costMicros, agg.clicks).toString(),
          cpmMicros: computeCpmMicros(agg.costMicros, agg.impressions).toString(),
          conversions: agg.conversions.toFixed(4),
          conversionValueMicros: agg.conversionValueMicros.toString(),
          roas: computeRoas(agg.conversionValueMicros, agg.costMicros),
          cpaMicros: agg.conversions > 0 ? computeCpaMicros(agg.costMicros, agg.conversions).toString() : null,
          // Meta reach is non-additive across days/entities: expose exact value only for a single Meta row
          reach: agg.hasMeta && agg.reachRowCount === 1 ? agg.reach : null,
          frequency:
            agg.hasMeta && agg.freqWeight > 0 ? roundTo(agg.freqWeightedSum / agg.freqWeight, 2) : null,
          impressionShare:
            agg.hasGoogle && agg.isWeight > 0 ? roundTo(agg.isWeightedSum / agg.isWeight, 4) : null,
          lostIsBudget:
            agg.hasGoogle && agg.isWeight > 0
              ? roundTo(agg.lostBudgetWeightedSum / agg.isWeight, 4)
              : null,
          lostIsRank:
            agg.hasGoogle && agg.isWeight > 0
              ? roundTo(agg.lostRankWeightedSum / agg.isWeight, 4)
              : null,
        }));
    };

    const timeseries: TimeseriesResponse = {
      period: { from, to },
      currency,
      series: buildSeries(currentRows),
      previousSeries: buildSeries(prevRows),
      annotations: annotations.map((a) => ({
        id: a.id,
        date: formatIsoDateUtc(a.date),
        text: a.text,
        platform: a.platform,
      })),
    };
    return { timeseries, currentRows, prevRows, toWorkspace };
  }

  async getCampaignsTable(query: CampaignsAnalyticsQuery): Promise<CampaignsAnalyticsResponse> {
    if (
      query.level === 'keyword' &&
      query.platform &&
      !supportsCapability(query.platform, 'KEYWORD_METRICS')
    ) {
      throw new NotSupportedError(
        `Keyword-level analytics are not supported on platform ${query.platform}.`,
      );
    }

    const levelToEntityType: Record<CampaignsAnalyticsQuery['level'], EntityType> = {
      campaign: 'CAMPAIGN',
      ad_group: 'AD_GROUP',
      ad: 'AD',
      keyword: 'KEYWORD',
    };
    const entityType = levelToEntityType[query.level];
    const metricFilter = {
      ...query,
      campaignId: query.level === 'ad_group' ? query.parentId ?? query.campaignId : query.campaignId,
      adGroupId: query.level === 'ad' || query.level === 'keyword'
        ? query.parentId ?? query.adGroupId
        : query.adGroupId,
    };
    const { from, to, prevFrom, prevTo } = await this.resolvePeriod(metricFilter, entityType);
    const needsTrueMetrics = query.level === 'campaign' || query.level === 'ad';

    const [curMetrics, prevMetrics, accounts] = await Promise.all([
      this.repo.findMetricDailyRows({ filter: metricFilter, entityType, from, to }),
      query.compareTo === 'previous'
        ? this.repo.findMetricDailyRows({ filter: metricFilter, entityType, from: prevFrom, to: prevTo })
        : Promise.resolve([]),
      needsTrueMetrics ? this.repo.findAccounts(query) : Promise.resolve([]),
    ]);

    const orders = needsTrueMetrics
      ? await (() => {
          const tz = this.resolveReportingTimezone(accounts);
          const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(from, to, tz);
          return this.repo.findOrdersWithTouchpoints(startUtc, endUtc);
        })()
      : [];

    const convertCurrency = needsTrueMetrics
      ? await this.buildPairConverter([
          ...accounts.map((a) => a.currency),
          ...orders.map((o) => o.currency),
        ])
      : (amount: bigint) => amount;

    const recognizedOrders = needsTrueMetrics
      ? orders.filter((o) => o.status === 'COMPLETED' || o.status === 'PROCESSING')
      : [];

    const entityCurrencyMap = new Map<string, string>();
    const attributedByCampaign = new Map<
      string,
      { validOrders: number; revenueMicros: bigint; grossProfitMicros: bigint }
    >();
    const attributedByAd = new Map<
      string,
      { validOrders: number; revenueMicros: bigint; grossProfitMicros: bigint }
    >();

    const curMap = new Map<string, AggregatedMetric>();
    for (const r of curMetrics) {
      const agg = curMap.get(r.entityId) ?? createEmptyAgg();
      accumulateMetric(agg, r);
      curMap.set(r.entityId, agg);
    }

    const prevMap = new Map<string, AggregatedMetric>();
    for (const r of prevMetrics) {
      const agg = prevMap.get(r.entityId) ?? createEmptyAgg();
      accumulateMetric(agg, r);
      prevMap.set(r.entityId, agg);
    }

    const toMetricsObj = (agg: AggregatedMetric, platform: Platform) => ({
      costMicros: agg.costMicros.toString(),
      impressions: agg.impressions,
      clicks: agg.clicks,
      ctr: computeCtr(agg.clicks, agg.impressions),
      cpcMicros: computeCpcMicros(agg.costMicros, agg.clicks).toString(),
      cpmMicros: computeCpmMicros(agg.costMicros, agg.impressions).toString(),
      conversions: agg.conversions.toFixed(4),
      conversionValueMicros: agg.conversionValueMicros.toString(),
      roas: computeRoas(agg.conversionValueMicros, agg.costMicros),
      cpaMicros: agg.conversions > 0 ? computeCpaMicros(agg.costMicros, agg.conversions).toString() : null,
      ...(platform === 'GOOGLE' && agg.isWeight > 0
        ? {
            impressionShare: roundTo(agg.isWeightedSum / agg.isWeight, 4),
            lostIsBudget: roundTo(agg.lostBudgetWeightedSum / agg.isWeight, 4),
            lostIsRank: roundTo(agg.lostRankWeightedSum / agg.isWeight, 4),
          }
        : {}),
      ...(platform === 'META'
        ? {
            // Meta reach is non-additive across multiple days/entities
            reach: agg.reachRowCount === 1 ? agg.reach : null,
            frequency: agg.freqWeight > 0 ? roundTo(agg.freqWeightedSum / agg.freqWeight, 2) : null,
          }
        : {}),
      ...(agg.videoViews3s > 0
        ? {
            videoViews3s: agg.videoViews3s,
            thruPlays: agg.thruPlays,
            videoP25: agg.videoP25,
            videoP50: agg.videoP50,
            videoP75: agg.videoP75,
            videoP100: agg.videoP100,
          }
        : {}),
    });

    let rows: CampaignTableRow[] = [];

    if (query.level === 'campaign') {
      const campaigns = await this.repo.findCampaigns(query, query.status, query.q);
      for (const c of campaigns) entityCurrencyMap.set(c.id, c.account.currency);
      for (const order of recognizedOrders) {
        const lastTp = order.touchpoints[order.touchpoints.length - 1];
        if (!lastTp?.campaignId) continue;
        const targetCurrency = entityCurrencyMap.get(lastTp.campaignId) ?? order.currency;
        const bucket = attributedByCampaign.get(lastTp.campaignId) ?? {
          validOrders: 0,
          revenueMicros: 0n,
          grossProfitMicros: 0n,
        };
        bucket.validOrders += 1;
        bucket.revenueMicros += convertCurrency(order.revenueMicros, order.currency, targetCurrency);
        bucket.grossProfitMicros += convertCurrency(
          order.grossProfitMicros,
          order.currency,
          targetCurrency,
        );
        attributedByCampaign.set(lastTp.campaignId, bucket);
      }

      rows = campaigns.map((c) => {
        const agg = curMap.get(c.id) ?? createEmptyAgg();
        const prev = prevMap.get(c.id) ?? createEmptyAgg();
        const metrics = toMetricsObj(agg, c.platform);
        const attributed = attributedByCampaign.get(c.id) ?? {
          validOrders: 0,
          revenueMicros: 0n,
          grossProfitMicros: 0n,
        };
        return {
          id: c.id,
          hasMetrics: curMap.has(c.id),
          externalId: c.externalId,
          platform: c.platform,
          accountId: c.accountId,
          parentId: null,
          name: c.name,
          status: c.status,
          level: 'campaign',
          currency: c.account.currency,
          dailyBudgetMicros: c.dailyBudgetMicros !== null ? c.dailyBudgetMicros.toString() : null,
          objective: c.objective,
          channelType: c.channelType,
          biddingStrategy: c.biddingStrategy,
          metrics,
          trueMetrics: buildTrueMetrics(agg, attributed),
          ...(query.compareTo === 'previous'
            ? {
                deltaPct: {
                  costMicros: computeBigIntDeltaPct(agg.costMicros, prev.costMicros),
                  roas: computeDeltaPct(
                    metrics.roas,
                    computeRoas(prev.conversionValueMicros, prev.costMicros),
                  ),
                },
              }
            : {}),
        };
      });
    } else if (query.level === 'ad_group') {
      const adGroups = await this.repo.findAdGroups(query, query.parentId, query.status, query.q);
      rows = adGroups.map((g) => {
        const agg = curMap.get(g.id) ?? createEmptyAgg();
        const metrics = toMetricsObj(agg, g.platform);
        return {
          id: g.id,
          hasMetrics: curMap.has(g.id),
          externalId: g.externalId,
          platform: g.platform,
          accountId: g.campaign.accountId,
          parentId: g.campaignId,
          name: g.name,
          status: g.status,
          level: 'ad_group',
          currency: g.campaign.account.currency,
          dailyBudgetMicros: g.dailyBudgetMicros !== null ? g.dailyBudgetMicros.toString() : null,
          bidAmountMicros: g.bidAmountMicros !== null ? g.bidAmountMicros.toString() : null,
          learningStatus: g.learningStatus,
          metrics,
        };
      });
    } else if (query.level === 'ad') {
      const ads = await this.repo.findAds(query, query.parentId, query.status, query.q);
      for (const a of ads) entityCurrencyMap.set(a.id, a.adGroup.campaign.account.currency);
      for (const order of recognizedOrders) {
        const lastTp = order.touchpoints[order.touchpoints.length - 1];
        if (!lastTp?.adId) continue;
        const targetCurrency = entityCurrencyMap.get(lastTp.adId) ?? order.currency;
        const bucket = attributedByAd.get(lastTp.adId) ?? {
          validOrders: 0,
          revenueMicros: 0n,
          grossProfitMicros: 0n,
        };
        bucket.validOrders += 1;
        bucket.revenueMicros += convertCurrency(order.revenueMicros, order.currency, targetCurrency);
        bucket.grossProfitMicros += convertCurrency(
          order.grossProfitMicros,
          order.currency,
          targetCurrency,
        );
        attributedByAd.set(lastTp.adId, bucket);
      }

      rows = ads.map((a) => {
        const agg = curMap.get(a.id) ?? createEmptyAgg();
        const metrics = toMetricsObj(agg, a.platform);
        const attributed = attributedByAd.get(a.id) ?? {
          validOrders: 0,
          revenueMicros: 0n,
          grossProfitMicros: 0n,
        };
        return {
          id: a.id,
          hasMetrics: curMap.has(a.id),
          externalId: a.externalId,
          platform: a.platform,
          accountId: a.adGroup.campaign.accountId,
          parentId: a.adGroupId,
          name: a.name,
          status: a.status,
          level: 'ad',
          currency: a.adGroup.campaign.account.currency,
          dailyBudgetMicros: null,
          creativeId: a.creativeId,
          disapprovalReason: a.disapprovalReason,
          quality:
            a.platform === 'META'
              ? {
                  qualityRanking: a.qualityRanking,
                  engagementRanking: a.engagementRanking,
                  conversionRanking: a.conversionRanking,
                }
              : null,
          metrics,
          trueMetrics: buildTrueMetrics(agg, attributed),
        };
      });
    } else {
      const keywords = await this.repo.findKeywords(query, query.parentId, query.status, query.q);
      rows = keywords.map((k) => {
        const agg = curMap.get(k.id) ?? createEmptyAgg();
        const metrics = toMetricsObj(agg, 'GOOGLE');
        return {
          id: k.id,
          hasMetrics: curMap.has(k.id),
          externalId: k.externalId,
          platform: 'GOOGLE',
          accountId: k.adGroup.campaign.accountId,
          parentId: k.adGroupId,
          name: k.text,
          status: k.status,
          level: 'keyword',
          currency: k.adGroup.campaign.account.currency,
          dailyBudgetMicros: null,
          matchType: k.matchType,
          avgCpcMicros: k.avgCpcMicros !== null ? k.avgCpcMicros.toString() : null,
          quality: {
            qualityScore: k.qualityScore,
            expectedCtr: k.expectedCtr,
            adRelevance: k.adRelevance,
            landingPageExperience: k.landingPageExperience,
          },
          metrics,
        };
      });
    }

    // Sort
    const getSortValue = (r: CampaignTableRow): number => {
      switch (query.sort) {
        case 'costMicros':
          return Number(r.metrics.costMicros);
        case 'clicks':
          return r.metrics.clicks;
        case 'impressions':
          return r.metrics.impressions;
        case 'conversions':
          return Number(r.metrics.conversions);
        case 'roas':
          return r.metrics.roas;
        case 'ctr':
          return r.metrics.ctr;
        case 'cpcMicros':
          return Number(r.metrics.cpcMicros);
        case 'cpmMicros':
          return Number(r.metrics.cpmMicros ?? '0');
        case 'cpaMicros':
          return Number(r.metrics.cpaMicros);
        case 'trueRoas':
          return r.trueMetrics?.trueRoas ?? -1;
        case 'truePoas':
          return r.trueMetrics?.truePoas ?? -1;
        case 'impressionShare':
          return r.metrics.impressionShare ?? -1;
        case 'frequency':
          return r.metrics.frequency ?? -1;
        case 'qualityScore':
          return typeof r.quality?.['qualityScore'] === 'number'
            ? (r.quality['qualityScore'] as number)
            : -1;
      }
    };

    const distinctRowCurrencies = new Set(rows.map((r) => r.currency));
    const sortToWorkspace =
      distinctRowCurrencies.size > 1
        ? (await this.resolveCurrencyAndFx(query, Array.from(distinctRowCurrencies))).toWorkspace
        : (amount: bigint) => amount;

    const dir = query.order === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (a.hasMetrics !== b.hasMetrics) return a.hasMetrics ? -1 : 1;
      if (
        query.sort === 'costMicros'  ||
        query.sort === 'cpcMicros' ||
        query.sort === 'cpmMicros' ||
        query.sort === 'cpaMicros'
      ) {
        const left = a.metrics[query.sort];
        const right = b.metrics[query.sort];
        if (left === null || right === null) {
          return left === right ? 0 : left === null ? 1 : -1;
        }
        const aVal = sortToWorkspace(BigInt(left), a.currency);
        const bVal = sortToWorkspace(BigInt(right), b.currency);
        return compareBigIntDesc(aVal, bVal) * dir * -1;
      }
      return (getSortValue(a) - getSortValue(b)) * dir;
    });

    // Offset cursor pagination (base64 offset string)
    const offset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
    const page = rows.slice(offset, offset + query.limit);
    const nextCursor = offset + query.limit < rows.length ? String(offset + query.limit) : null;

    return { data: page, nextCursor };
  }

  async getBreakdown(query: BreakdownAnalyticsQuery): Promise<BreakdownResponse> {
    if (query.adGroupId) {
      throw new NotSupportedError('Dimensional breakdowns are currently synced at campaign level.');
    }
    const { currency, accountCurrencyById, toWorkspace } = await this.resolveCurrencyAndFx(query);
    const { from, to } = await this.resolvePeriod(query);
    const breakdownType = query.type.toUpperCase() as BreakdownType;

    if (query.platform && !supportsBreakdownType(query.platform, breakdownType)) {
      throw new NotSupportedError(
        `${breakdownType} breakdown is not supported on platform ${query.platform}.`,
      );
    }

    const rawRows = await this.repo.findBreakdownRows({
      filter: query,
      breakdownType,
      from,
      to,
    });

    const grouped = new Map<
      string,
      {
        impressions: number;
        clicks: number;
        costMicros: bigint;
        conversions: number;
        conversionValueMicros: bigint;
      }
    >();

    for (const r of rawRows) {
      const srcCur = accountCurrencyById.get(r.accountId);
      const cur = grouped.get(r.breakdownValue) ?? {
        impressions: 0,
        clicks: 0,
        costMicros: 0n,
        conversions: 0,
        conversionValueMicros: 0n,
      };
      cur.impressions += r.impressions;
      cur.clicks += r.clicks;
      cur.costMicros += toWorkspace(r.costMicros, srcCur);
      cur.conversions += Number(r.conversions);
      cur.conversionValueMicros += toWorkspace(r.conversionValueMicros, srcCur);
      grouped.set(r.breakdownValue, cur);
    }

    const isMetaRestricted = ['REGION', 'HOUR_OF_DAY', 'HOUR_X_DAY'].includes(breakdownType)
      && (query.platform === 'META' || rawRows.some((row) => row.platform === 'META'));
    if (isMetaRestricted && (query.metric === 'conversions' || query.metric === 'roas')) {
      throw new NotSupportedError('Meta does not provide offsite purchase reporting for this breakdown.');
    }

    const rows = Array.from(grouped.entries())
      .map(([value, agg]) => ({
        value,
        costMicros: agg.costMicros.toString(),
        impressions: agg.impressions,
        clicks: agg.clicks,
        ctr: computeCtr(agg.clicks, agg.impressions),
        cpcMicros: computeCpcMicros(agg.costMicros, agg.clicks).toString(),
        cpmMicros: computeCpmMicros(agg.costMicros, agg.impressions).toString(),
        conversions: isMetaRestricted ? null : agg.conversions.toFixed(4),
        conversionValueMicros: isMetaRestricted ? null : agg.conversionValueMicros.toString(),
        roas: isMetaRestricted ? null : computeRoas(agg.conversionValueMicros, agg.costMicros),
      }))
      .sort((a, b) => compareBigIntDesc(BigInt(a.costMicros), BigInt(b.costMicros)));

    return {
      type: query.type,
      metric: query.metric,
      currency,
      rows,
    };
  }

  async getSearchTerms(query: SearchTermsAnalyticsQuery): Promise<SearchTermsResponse> {
    if (query.platform && !supportsCapability(query.platform, 'SEARCH_TERMS')) {
      throw new NotSupportedError(
        `Search terms are not supported on platform ${query.platform}.`,
      );
    }

    const { currency, accountCurrencyById, toWorkspace } = await this.resolveCurrencyAndFx({
      ...query,
      platform: 'GOOGLE',
    });
    const { from, to } = await this.resolvePeriod(query);
    const minCostMicros = parseMicros(query.minCostMicros);

    const rawRows = await this.repo.findSearchTermRows({
      filter: query,
      from,
      to,
      q: query.q,
    });

    const grouped = new Map<
      string,
      {
        term: string;
        campaignId: string;
        adGroupId: string;
        matchType: string;
        impressions: number;
        clicks: number;
        costMicros: bigint;
        conversions: number;
        conversionValueMicros: bigint;
      }
    >();

    let totalCostMicros = 0n;
    for (const r of rawRows) {
      const srcCur = accountCurrencyById.get(r.campaign.accountId);
      const fxCost = toWorkspace(r.costMicros, srcCur);
      const fxConvVal = toWorkspace(r.conversionValueMicros, srcCur);
      totalCostMicros += fxCost;
      const key = `${r.campaignId}|${r.adGroupId}|${r.term}|${r.matchType}`;
      const cur = grouped.get(key) ?? {
        term: r.term,
        campaignId: r.campaignId,
        adGroupId: r.adGroupId,
        matchType: r.matchType,
        impressions: 0,
        clicks: 0,
        costMicros: 0n,
        conversions: 0,
        conversionValueMicros: 0n,
      };
      cur.impressions += r.impressions;
      cur.clicks += r.clicks;
      cur.costMicros += fxCost;
      cur.conversions += Number(r.conversions);
      cur.conversionValueMicros += fxConvVal;
      grouped.set(key, cur);
    }

    let wastedCostMicros = 0n;
    const allItems = Array.from(grouped.values()).map((item) => {
      const isWaste = item.conversions === 0 && item.costMicros >= minCostMicros;
      if (isWaste) wastedCostMicros += item.costMicros;
      return {
        term: item.term,
        campaignId: item.campaignId,
        adGroupId: item.adGroupId,
        matchType: item.matchType,
        costMicros: item.costMicros.toString(),
        impressions: item.impressions,
        clicks: item.clicks,
        conversions: item.conversions.toFixed(4),
        conversionValueMicros: item.conversionValueMicros.toString(),
        ctr: computeCtr(item.clicks, item.impressions),
        cpcMicros: computeCpcMicros(item.costMicros, item.clicks).toString(),
        cpmMicros: computeCpmMicros(item.costMicros, item.impressions).toString(),
        cpaMicros: computeCpaMicros(item.costMicros, item.conversions).toString(),
        roas: computeRoas(item.conversionValueMicros, item.costMicros),
        isWaste,
        suggestedNegative: isWaste ? suggestNegativeKeyword(item.term) : null,
      };
    });

    const filtered = (query.wasteOnly ? allItems.filter((i) => i.isWaste) : allItems).sort(
      (a, b) => compareBigIntDesc(BigInt(a.costMicros), BigInt(b.costMicros)),
    );

    const offset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
    const page = filtered.slice(offset, offset + query.limit);
    const nextCursor = offset + query.limit < filtered.length ? String(offset + query.limit) : null;

    const wasteSharePct =
      totalCostMicros > 0n ? roundTo((Number(wastedCostMicros) / Number(totalCostMicros)) * 100, 1) : 0;

    return {
      currency,
      data: page,
      summary: {
        wastedCostMicros: wastedCostMicros.toString(),
        wasteSharePct,
      },
      nextCursor,
    };
  }

  async getQualityScore(query: BaseAnalyticsFilter): Promise<QualityScoreResponse> {
    if (query.platform && !supportsCapability(query.platform, 'QUALITY_SCORE')) {
      throw new NotSupportedError(
        `Quality Score analytics are not supported on platform ${query.platform}.`,
      );
    }

    const { toWorkspace } = await this.resolveCurrencyAndFx({ ...query, platform: 'GOOGLE' });
    const { from, to } = await this.resolvePeriod(query);
    const [keywords, kwMetrics] = await Promise.all([
      this.repo.findKeywords(query),
      this.repo.findMetricDailyRows({
        filter: { ...query, platform: 'GOOGLE' },
        entityType: 'KEYWORD',
        from,
        to,
      }),
    ]);

    const metricsByKw = new Map<string, { costMicros: bigint; conversions: number }>();
    for (const m of kwMetrics) {
      const cur = metricsByKw.get(m.entityId) ?? { costMicros: 0n, conversions: 0 };
      cur.costMicros += toWorkspace(m.costMicros, m.currency);
      cur.conversions += Number(m.conversions);
      metricsByKw.set(m.entityId, cur);
    }

    const distMap = new Map<number, { keywordCount: number; costMicros: bigint }>();
    const expectedCtr: Record<string, number> = {
      BELOW_AVERAGE: 0,
      AVERAGE: 0,
      ABOVE_AVERAGE: 0,
    };
    const adRelevance: Record<string, number> = {
      BELOW_AVERAGE: 0,
      AVERAGE: 0,
      ABOVE_AVERAGE: 0,
    };
    const landingPageExperience: Record<string, number> = {
      BELOW_AVERAGE: 0,
      AVERAGE: 0,
      ABOVE_AVERAGE: 0,
    };

    let weightedSum = 0;
    let totalWeight = 0;
    const lowScoreKeywords: QualityScoreResponse['lowScoreKeywords'] = [];

    for (const kw of keywords) {
      const m = metricsByKw.get(kw.id) ?? { costMicros: 0n, conversions: 0 };
      if (kw.qualityScore !== null) {
        const entry = distMap.get(kw.qualityScore) ?? { keywordCount: 0, costMicros: 0n };
        entry.keywordCount += 1;
        entry.costMicros += m.costMicros;
        distMap.set(kw.qualityScore, entry);

        const weight = Number(m.costMicros) > 0 ? Number(m.costMicros) : 1;
        weightedSum += kw.qualityScore * weight;
        totalWeight += weight;

        if (kw.qualityScore <= 5) {
          lowScoreKeywords.push({
            keywordId: kw.id,
            adGroupId: kw.adGroupId,
            campaignId: kw.adGroup.campaignId,
            text: kw.text,
            matchType: kw.matchType,
            qualityScore: kw.qualityScore,
            expectedCtr: kw.expectedCtr,
            adRelevance: kw.adRelevance,
            landingPageExperience: kw.landingPageExperience,
            costMicros: m.costMicros.toString(),
            conversions: m.conversions.toFixed(4),
          });
        }
      }

      if (kw.expectedCtr && expectedCtr[kw.expectedCtr] !== undefined) {
        expectedCtr[kw.expectedCtr] = (expectedCtr[kw.expectedCtr] ?? 0) + 1;
      }
      if (kw.adRelevance && adRelevance[kw.adRelevance] !== undefined) {
        adRelevance[kw.adRelevance] = (adRelevance[kw.adRelevance] ?? 0) + 1;
      }
      if (kw.landingPageExperience && landingPageExperience[kw.landingPageExperience] !== undefined) {
        landingPageExperience[kw.landingPageExperience] =
          (landingPageExperience[kw.landingPageExperience] ?? 0) + 1;
      }
    }

    lowScoreKeywords.sort((a, b) => Number(b.costMicros) - Number(a.costMicros));

    return {
      spendWeightedQualityScore: totalWeight > 0 ? roundTo(weightedSum / totalWeight, 2) : 0,
      distribution: Array.from(distMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([score, d]) => ({
          score,
          keywordCount: d.keywordCount,
          costMicros: d.costMicros.toString(),
        })),
      componentBreakdown: { expectedCtr, adRelevance, landingPageExperience },
      lowScoreKeywords,
    };
  }

  async getAuctionInsights(query: BaseAnalyticsFilter): Promise<AuctionInsightsResponse> {
    if (query.platform && !supportsCapability(query.platform, 'AUCTION_INSIGHTS')) {
      throw new NotSupportedError(
        `Auction insights are not supported on platform ${query.platform}.`,
      );
    }

    const { from, to } = await this.resolvePeriod(query);
    const rows = await this.repo.findAuctionInsightRows({ filter: query, from, to });

    const byDomain = new Map<
      string,
      { count: number; isSum: number; overlapSum: number; outrankSum: number }
    >();
    for (const r of rows) {
      const cur = byDomain.get(r.competitorDomain) ?? {
        count: 0,
        isSum: 0,
        overlapSum: 0,
        outrankSum: 0,
      };
      cur.count += 1;
      cur.isSum += Number(r.impressionShare);
      cur.overlapSum += Number(r.overlapRate);
      cur.outrankSum += Number(r.outrankingShare);
      byDomain.set(r.competitorDomain, cur);
    }

    return {
      data: Array.from(byDomain.entries())
        .map(([competitorDomain, d]) => ({
          competitorDomain,
          impressionShare: roundTo(d.isSum / d.count, 4),
          overlapRate: roundTo(d.overlapSum / d.count, 4),
          outrankingShare: roundTo(d.outrankSum / d.count, 4),
        }))
        .sort((a, b) => b.impressionShare - a.impressionShare),
    };
  }

  async getCreatives(query: CreativesAnalyticsQuery): Promise<CreativesAnalyticsResponse> {
    const { from, to } = await this.resolvePeriod(query);
    const [creatives, adMetrics] = await Promise.all([
      this.repo.findCreatives(query, query.type as CreativeType | undefined),
      this.repo.findMetricDailyRows({ filter: query, entityType: 'AD', from, to }),
    ]);

    const metricsByAd = new Map<string, AggregatedMetric>();
    for (const r of adMetrics) {
      const agg = metricsByAd.get(r.entityId) ?? createEmptyAgg();
      accumulateMetric(agg, r);
      metricsByAd.set(r.entityId, agg);
    }

    const items = creatives.map((cr) => {
      const agg = createEmptyAgg();
      for (const ad of cr.ads) {
        const adAgg = metricsByAd.get(ad.id);
        if (!adAgg) continue;
        agg.costMicros += adAgg.costMicros;
        agg.impressions += adAgg.impressions;
        agg.clicks += adAgg.clicks;
        agg.conversions += adAgg.conversions;
        agg.conversionValueMicros += adAgg.conversionValueMicros;
        agg.freqWeightedSum += adAgg.freqWeightedSum;
        agg.freqWeight += adAgg.freqWeight;
        agg.videoViews3s += adAgg.videoViews3s;
        agg.thruPlays += adAgg.thruPlays;
        agg.videoP25 += adAgg.videoP25;
        agg.videoP50 += adAgg.videoP50;
        agg.videoP75 += adAgg.videoP75;
        agg.videoP100 += adAgg.videoP100;
      }

      const hasVideo =
        (cr.type === 'VIDEO' || cr.type === 'YOUTUBE_VIDEO') && agg.videoViews3s > 0;
      return {
        creativeId: cr.id,
        platform: cr.platform,
        type: cr.type,
        name: cr.name,
        headline: cr.headline,
        callToAction: cr.callToAction,
        thumbnailUrl: cr.thumbnailUrl,
        adCount: cr.ads.length,
        currency: cr.account.currency,
        metrics: {
          costMicros: agg.costMicros.toString(),
          impressions: agg.impressions,
          clicks: agg.clicks,
          ctr: computeCtr(agg.clicks, agg.impressions),
          cpcMicros: computeCpcMicros(agg.costMicros, agg.clicks).toString(),
          cpmMicros: computeCpmMicros(agg.costMicros, agg.impressions).toString(),
          conversions: agg.conversions.toFixed(4),
          conversionValueMicros: agg.conversionValueMicros.toString(),
          roas: computeRoas(agg.conversionValueMicros, agg.costMicros),
          frequency:
            cr.platform === 'META' && agg.freqWeight > 0
              ? roundTo(agg.freqWeightedSum / agg.freqWeight, 2)
              : null,
        },
        videoFunnel: hasVideo
          ? {
              views3s: agg.videoViews3s,
              hookRate: agg.impressions > 0 ? roundTo(agg.videoViews3s / agg.impressions, 4) : 0,
              thruPlays: agg.thruPlays,
              holdRate: agg.impressions > 0 ? roundTo(agg.thruPlays / agg.impressions, 4) : 0,
              p25: agg.videoP25,
              p50: agg.videoP50,
              p75: agg.videoP75,
              p100: agg.videoP100,
            }
          : null,
        assets: Array.isArray(cr.assets) ? (cr.assets as Array<Record<string, unknown>>) : null,
      };
    });

    const creativeCurrencies = new Set(items.map((it) => it.currency));
    const creativeSortFx =
      creativeCurrencies.size > 1
        ? (await this.resolveCurrencyAndFx(query, Array.from(creativeCurrencies))).toWorkspace
        : (amount: bigint) => amount;
    items.sort((a, b) =>
      compareBigIntDesc(
        creativeSortFx(BigInt(a.metrics.costMicros), a.currency),
        creativeSortFx(BigInt(b.metrics.costMicros), b.currency),
      ),
    );
    const offset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
    const page = items.slice(offset, offset + query.limit);
    const nextCursor = offset + query.limit < items.length ? String(offset + query.limit) : null;

    return { data: page, nextCursor };
  }

  async getCreativeFatigue(query: CreativeFatigueQuery): Promise<CreativeFatigueResponse> {
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx({
      ...query,
      platform: 'META',
    });
    const { to } = await this.resolvePeriod(query);
    const windowDays = 14;
    const from = addDaysUtc(to, -(windowDays - 1));

    const [ads, adRows] = await Promise.all([
      this.repo.findAds({ ...query, platform: 'META' }),
      this.repo.findMetricDailyRows({
        filter: { ...query, platform: 'META' },
        entityType: 'AD',
        from,
        to,
      }),
    ]);

    const rowsByAd = new Map<string, MetricDaily[]>();
    for (const r of adRows) {
      const list = rowsByAd.get(r.entityId) ?? [];
      list.push(r);
      rowsByAd.set(r.entityId, list);
    }

    const severityRank = { INFO: 1, WARNING: 2, CRITICAL: 3 } as const;
    const minRank = query.minSeverity ? severityRank[query.minSeverity] : 1;

    const fatigued: CreativeFatigueItem[] = [];

    for (const ad of ads) {
      if (!ad.creativeId) continue;
      const series = (rowsByAd.get(ad.id) ?? []).sort((a, b) => a.date.getTime() - b.date.getTime());
      if (series.length < 7) continue;

      const freqs = series.map((r) => Number(r.frequency ?? 0));
      const ctrs = series.map((r) => (r.impressions > 0 ? r.clicks / r.impressions : 0));

      const freqSlope = computeLinearSlope(freqs);
      const ctrSlope = computeLinearSlope(ctrs);

      const startFreq = freqs[0] ?? 0;
      const endFreq = freqs[freqs.length - 1] ?? 0;
      const startCtr = ctrs[0] ?? 0;
      const endCtr = ctrs[ctrs.length - 1] ?? 0;
      const ctrDropRatio = startCtr > 0 ? (startCtr - endCtr) / startCtr : 0;

      if (freqSlope > 0.08 && ctrSlope < -0.0004 && endFreq >= 3.0 && ctrDropRatio >= 0.25) {
        const severity: 'INFO' | 'WARNING' | 'CRITICAL' =
          endFreq >= 4.2 && ctrDropRatio >= 0.4 ? 'CRITICAL' : 'WARNING';
        if (severityRank[severity] < minRank) continue;

        const trailingHalf = series.slice(Math.floor(series.length / 2));
        const trailingSpend = trailingHalf.reduce(
          (sum, r) => sum + toWorkspace(r.costMicros, r.currency),
          0n,
        );
        const estimatedWasteMicros = (trailingSpend * BigInt(Math.round(ctrDropRatio * 100))) / 100n;

        fatigued.push({
          creativeId: ad.creativeId,
          adId: ad.id,
          name: ad.creative?.name ?? ad.name,
          platform: 'META',
          severity,
          windowDays: series.length,
          frequency: { start: roundTo(startFreq, 2), end: roundTo(endFreq, 2) },
          ctr: { start: roundTo(startCtr, 4), end: roundTo(endCtr, 4) },
          estimatedWasteMicros: estimatedWasteMicros.toString(),
          recommendation: 'Rotate in a fresh creative variation or expand audience targeting.',
        });
      }
    }

    fatigued.sort((a, b) => compareBigIntDesc(BigInt(a.estimatedWasteMicros), BigInt(b.estimatedWasteMicros)));
    return { currency, data: fatigued };
  }

  async getCrossChannel(query: BaseAnalyticsFilter): Promise<CrossChannelResponse> {
    const [{ from, to }, accounts] = await Promise.all([
      this.resolvePeriod(query),
      this.repo.findAccounts(query),
    ]);
    const reportingTimezone = this.resolveReportingTimezone(accounts);
    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(from, to, reportingTimezone);

    const [campaignRows, campaigns, rangeOrders] = await Promise.all([
      this.repo.findMetricDailyRows({ filter: query, entityType: 'CAMPAIGN', from, to }),
      this.repo.findCampaigns(query),
      this.repo.findOrdersWithTouchpoints(startUtc, endUtc),
    ]);

    const scopedCampaignIds = new Set(campaigns.map((campaign) => campaign.id));
    const orders = query.platform || query.accountId || query.campaignId
      ? rangeOrders.filter((order) => order.touchpoints.some((touch) =>
          (!query.platform || touch.platform === query.platform) &&
          (!(query.accountId || query.campaignId) || (touch.campaignId !== null && scopedCampaignIds.has(touch.campaignId))),
        ))
      : rangeOrders;
    const orderCurrencies = Array.from(new Set(orders.map((o) => o.currency)));
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx(
      query,
      orderCurrencies,
      accounts,
    );

    let totalSpendMicros = 0n;
    let totalClaimedConversions = 0;
    const spendByPlatform = new Map<Platform, bigint>();
    const revByPlatform = new Map<Platform, bigint>();
    const dailyByCampaign = new Map<
      string,
      Array<{ spendUsd: number; revenueUsd: number; spendMicros: bigint; revMicros: bigint }>
    >();
    const dailyClicks = new Map<string, number>();
    const dailyConv = new Map<string, number>();

    for (const r of campaignRows) {
      const fxCost = toWorkspace(r.costMicros, r.currency);
      const fxVal = toWorkspace(r.conversionValueMicros, r.currency);
      totalSpendMicros += fxCost;
      totalClaimedConversions += Number(r.conversions);
      spendByPlatform.set(r.platform, (spendByPlatform.get(r.platform) ?? 0n) + fxCost);
      revByPlatform.set(r.platform, (revByPlatform.get(r.platform) ?? 0n) + fxVal);

      const list = dailyByCampaign.get(r.entityId) ?? [];
      list.push({
        spendUsd: Number(fxCost) / 1_000_000,
        revenueUsd: Number(fxVal) / 1_000_000,
        spendMicros: fxCost,
        revMicros: fxVal,
      });
      dailyByCampaign.set(r.entityId, list);

      const dateStr = formatIsoDateUtc(r.date);
      dailyClicks.set(dateStr, (dailyClicks.get(dateStr) ?? 0) + r.clicks);
      dailyConv.set(dateStr, (dailyConv.get(dateStr) ?? 0) + Number(r.conversions));
    }

    const recognizedOrders = orders.filter(
      (o) => o.status === 'COMPLETED' || o.status === 'PROCESSING',
    );
    let totalRevenueMicros = 0n;
    let newCustomers = 0;
    const doubleClaimsByDate = new Map<string, number>();
    const ordersByDate = new Map<string, number>();

    for (const order of recognizedOrders) {
      totalRevenueMicros += toWorkspace(order.revenueMicros, order.currency);
      if (order.isNewCustomer) newCustomers += 1;

      const dateStr = formatIsoDateInTz(order.orderedAt, reportingTimezone);
      ordersByDate.set(dateStr, (ordersByDate.get(dateStr) ?? 0) + 1);

      const platforms = new Set(order.touchpoints.map((tp) => tp.platform).filter(Boolean));
      if (platforms.has('GOOGLE') && platforms.has('META')) {
        doubleClaimsByDate.set(dateStr, (doubleClaimsByDate.get(dateStr) ?? 0) + 1);
      }
    }

    const actualOrders = recognizedOrders.length;
    const overClaimPct =
      actualOrders > 0 ? roundTo(((totalClaimedConversions - actualOrders) / actualOrders) * 100, 1) : 0;

    const unitEconomics = this.computeUnitEconomics(orders, totalSpendMicros, toWorkspace);

    const totalPlatformRevMicros =
      (revByPlatform.get('GOOGLE') ?? 0n) + (revByPlatform.get('META') ?? 0n);

    const channelMix = (['GOOGLE', 'META'] as const)
      .filter((p) => spendByPlatform.has(p))
      .map((platform) => {
        const sp = spendByPlatform.get(platform) ?? 0n;
        const rv = revByPlatform.get(platform) ?? 0n;
        return {
          platform,
          spendSharePct:
            totalSpendMicros > 0n ? roundTo((Number(sp) / Number(totalSpendMicros)) * 100, 1) : 0,
          revenueSharePct:
            totalPlatformRevMicros > 0n
              ? roundTo((Number(rv) / Number(totalPlatformRevMicros)) * 100, 1)
              : 0,
        };
      });

    const marginal = campaigns
      .filter((c) => dailyByCampaign.has(c.id))
      .map((c) => {
        const pts = dailyByCampaign.get(c.id)!;
        const fit = fitDiminishingReturnsCurve(pts);
        const sumSpendMicros = pts.reduce((s, p) => s + p.spendMicros, 0n);
        const sumRevMicros = pts.reduce((s, p) => s + p.revMicros, 0n);
        const avgDailySpendUsd =
          pts.length > 0 ? pts.reduce((s, p) => s + p.spendUsd, 0) / pts.length : 0;

        return {
          campaignId: c.id,
          name: c.name,
          platform: c.platform,
          averageRoas: computeRoas(sumRevMicros, sumSpendMicros),
          marginalRoas: roundTo(fit.marginalRoasAt(avgDailySpendUsd), 2),
          curveFit: { r2: fit.r2 },
        };
      })
      .sort((a, b) => b.marginalRoas - a.marginalRoas);

    const discrepancies: CrossChannelResponse['discrepancies'] = [];

    for (const [date, count] of doubleClaimsByDate.entries()) {
      if (count >= 15) {
        discrepancies.push({
          date,
          type: 'DOUBLE_CLAIM',
          orders: count,
          note: `${count} storefront orders had both Google and Meta touchpoints on ${date}.`,
        });
      }
    }

    for (const [date, clicks] of dailyClicks.entries()) {
      const conv = dailyConv.get(date) ?? 0;
      const actualOnDate = ordersByDate.get(date) ?? 0;
      if (clicks >= 200 && conv === 0) {
        discrepancies.push({
          date,
          type: 'TRACKING_BROKEN',
          orders: actualOnDate,
          note: `Platform conversions dropped to 0 despite ${clicks} clicks and ${actualOnDate} actual orders.`,
        });
      }
    }

    discrepancies.sort((a, b) => b.orders - a.orders);

    return {
      period: { from, to },
      currency,
      blended: {
        revenueMicros: totalRevenueMicros.toString(),
        spendMicros: totalSpendMicros.toString(),
        mer: computeRoas(totalRevenueMicros, totalSpendMicros),
        newCustomers,
        ncacMicros:
          newCustomers > 0 ? (totalSpendMicros / BigInt(newCustomers)).toString() : '0',
      },
      unitEconomics,
      platformClaimed: {
        conversions: totalClaimedConversions.toFixed(4),
        actualOrders,
        overClaimPct,
      },
      channelMix,
      marginal,
      discrepancies,
    };
  }

  async simulateBudget(body: BudgetSimulatorRequest): Promise<BudgetSimulatorResponse> {
    const { from, to } = body.period;
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx({});

    const [campaignRows, campaigns] = await Promise.all([
      this.repo.findMetricDailyRows({ filter: {}, entityType: 'CAMPAIGN', from, to }),
      this.repo.findCampaigns({}),
    ]);

    const periodDays = daysInclusive(from, to);
    const campaignById = new Map(campaigns.map((c) => [c.id, c]));

    const dailyByCampaign = new Map<
      string,
      Array<{ spendUsd: number; revenueUsd: number; spendMicros: bigint; revMicros: bigint }>
    >();

    for (const r of campaignRows) {
      const fxSpend = toWorkspace(r.costMicros, r.currency);
      const fxRev = toWorkspace(r.conversionValueMicros, r.currency);
      const list = dailyByCampaign.get(r.entityId) ?? [];
      list.push({
        spendUsd: Number(fxSpend) / 1_000_000,
        revenueUsd: Number(fxRev) / 1_000_000,
        spendMicros: fxSpend,
        revMicros: fxRev,
      });
      dailyByCampaign.set(r.entityId, list);
    }

    const fits = new Map<string, ReturnType<typeof fitDiminishingReturnsCurve>>();
    const baselineDailySpendUsd = new Map<string, number>();
    const scenarioDailySpendUsd = new Map<string, number>();

    let baselineTotalSpendMicros = 0n;
    let baselineTotalRevUsd = 0;
    let r2Sum = 0;
    let r2Count = 0;

    for (const [cmpId, pts] of dailyByCampaign.entries()) {
      const fit = fitDiminishingReturnsCurve(pts);
      fits.set(cmpId, fit);
      r2Sum += fit.r2;
      r2Count += 1;

      const totalSpendMicros = pts.reduce((s, p) => s + p.spendMicros, 0n);
      const avgDailySpend = Number(totalSpendMicros) / 1_000_000 / periodDays;
      baselineDailySpendUsd.set(cmpId, avgDailySpend);
      scenarioDailySpendUsd.set(cmpId, avgDailySpend);

      baselineTotalSpendMicros += totalSpendMicros;
      baselineTotalRevUsd += fit.predictRevenue(avgDailySpend) * periodDays;
    }

    // Apply each shift proportionally across matching source and target campaigns
    for (const shift of body.shifts) {
      const sourceIds = Array.from(scenarioDailySpendUsd.keys()).filter((id) => {
        const c = campaignById.get(id);
        if (!c) return false;
        if (shift.from.campaignId && c.id !== shift.from.campaignId) return false;
        if (shift.from.platform && c.platform !== shift.from.platform) return false;
        return true;
      });

      const targetIds = Array.from(scenarioDailySpendUsd.keys()).filter((id) => {
        const c = campaignById.get(id);
        if (!c) return false;
        if (shift.to.campaignId && c.id !== shift.to.campaignId) return false;
        if (shift.to.platform && c.platform !== shift.to.platform) return false;
        return true;
      });

      if (sourceIds.length === 0 || targetIds.length === 0) continue;

      let shiftedDailyUsd = 0;
      for (const sid of sourceIds) {
        const cur = scenarioDailySpendUsd.get(sid) ?? 0;
        const delta = cur * (shift.percent / 100);
        scenarioDailySpendUsd.set(sid, Math.max(0, cur - delta));
        shiftedDailyUsd += delta;
      }

      const targetTotalSpend = targetIds.reduce(
        (sum, tid) => sum + (scenarioDailySpendUsd.get(tid) ?? 0),
        0,
      );

      for (const tid of targetIds) {
        const cur = scenarioDailySpendUsd.get(tid) ?? 0;
        const share = targetTotalSpend > 0 ? cur / targetTotalSpend : 1 / targetIds.length;
        scenarioDailySpendUsd.set(tid, cur + shiftedDailyUsd * share);
      }
    }

    let scenarioTotalRevUsd = 0;
    for (const [cmpId, dailySpend] of scenarioDailySpendUsd.entries()) {
      const fit = fits.get(cmpId);
      if (!fit) continue;
      scenarioTotalRevUsd += fit.predictRevenue(dailySpend) * periodDays;
    }

    const baselineRevMicros = BigInt(Math.round(baselineTotalRevUsd * 1_000_000));
    const scenarioRevMicros = BigInt(Math.round(scenarioTotalRevUsd * 1_000_000));
    const deltaRevMicros = scenarioRevMicros - baselineRevMicros;
    const deltaPct =
      baselineRevMicros > 0n
        ? roundTo((Number(deltaRevMicros) / Number(baselineRevMicros)) * 100, 1)
        : 0;

    const avgR2 = r2Count > 0 ? r2Sum / r2Count : 0;
    const confidence: 'LOW' | 'MEDIUM' | 'HIGH' =
      avgR2 >= 0.75 ? 'HIGH' : avgR2 >= 0.45 ? 'MEDIUM' : 'LOW';

    return {
      currency,
      baseline: {
        spendMicros: baselineTotalSpendMicros.toString(),
        revenueMicros: baselineRevMicros.toString(),
      },
      scenario: {
        spendMicros: baselineTotalSpendMicros.toString(),
        revenueMicros: scenarioRevMicros.toString(),
      },
      delta: {
        revenueMicros: deltaRevMicros.toString(),
        revenuePct: deltaPct,
      },
      assumptions: [
        `Diminishing-returns curves (revenue = alpha * spend^beta) fitted per campaign over ${periodDays} days.`,
        'Simulation is read-only and does not modify live campaign budgets.',
      ],
      confidence,
    };
  }

  async getAttribution(query: AttributionQuery): Promise<AttributionResponse> {
    const [{ from, to }, accounts] = await Promise.all([
      this.resolvePeriod(query),
      this.repo.findAccounts(query),
    ]);
    const reportingTimezone = this.resolveReportingTimezone(accounts);
    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(from, to, reportingTimezone);

    const [orders, campaignRows, scopedCampaigns, scopedAds] = await Promise.all([
      this.repo.findOrdersWithTouchpoints(startUtc, endUtc),
      this.repo.findMetricDailyRows({
        filter: query,
        entityType: query.adGroupId ? 'AD_GROUP' : 'CAMPAIGN',
        from,
        to,
      }),
      query.accountId || query.campaignId || query.adGroupId
        ? this.repo.findCampaigns(query)
        : Promise.resolve([]),
      query.adGroupId ? this.repo.findAds(query) : Promise.resolve([]),
    ]);

    const scopedCampaignIds = new Set(scopedCampaigns.map((c) => c.id));
    const scopedAdIds = new Set(scopedAds.map((a) => a.id));
    const hasTouchScope = Boolean(
      query.platform || query.accountId || query.campaignId || query.adGroupId,
    );
    const isScopedTouchpoint = (tp: (typeof orders)[number]['touchpoints'][number]): boolean => {
      if (!hasTouchScope) return true;
      if (query.platform && tp.platform !== query.platform) return false;
      if (query.adGroupId && (!tp.adId || !scopedAdIds.has(tp.adId))) return false;
      if (query.accountId || query.campaignId) {
        if (!tp.campaignId || !scopedCampaignIds.has(tp.campaignId)) return false;
      }
      return true;
    };

    const recognizedOrders = orders.filter(
      (o) =>
        (o.status === 'COMPLETED' || o.status === 'PROCESSING') &&
        (!hasTouchScope || o.touchpoints.some(isScopedTouchpoint)),
    );
    const orderCurrencies = Array.from(new Set(recognizedOrders.map((o) => o.currency)));
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx(
      query,
      orderCurrencies,
      accounts,
    );

    const spendByPlatform = new Map<Platform, bigint>();
    for (const r of campaignRows) {
      spendByPlatform.set(
        r.platform,
        (spendByPlatform.get(r.platform) ?? 0n) + toWorkspace(r.costMicros, r.currency),
      );
    }

    const channelAgg = new Map<
      string,
      {
        channel: string;
        platform: Platform | null;
        orders: number;
        revenueMicros: bigint;
        grossProfitMicros: bigint;
      }
    >();
    const pathAgg = new Map<string, { path: string[]; orders: number; revenueMicros: bigint }>();

    for (const order of recognizedOrders) {
      const tps = order.touchpoints;
      if (tps.length === 0) continue;

      const fxOrderRevenue = toWorkspace(order.revenueMicros, order.currency);
      const fxOrderProfit = toWorkspace(order.grossProfitMicros, order.currency);

      let weights: number[];
      if (query.model === 'FIRST_TOUCH') {
        weights = tps.map((_, idx) => (idx === 0 ? 1 : 0));
      } else if (query.model === 'LAST_TOUCH') {
        weights = tps.map((_, idx) => (idx === tps.length - 1 ? 1 : 0));
      } else if (query.model === 'TIME_DECAY') {
        // Standard 7-day half-life time decay based on elapsed time from touchpoint to order
        const HALF_LIFE_MS = 7 * 86_400_000;
        const orderTimeMs = order.orderedAt.getTime();
        const raw = tps.map((tp) => {
          const ageMs = Math.max(0, orderTimeMs - tp.touchedAt.getTime());
          return Math.pow(2, -(ageMs / HALF_LIFE_MS));
        });
        const sum = raw.reduce((a, b) => a + b, 0);
        weights = sum > 0 ? raw.map((w) => w / sum) : tps.map(() => 1 / tps.length);
      } else {
        weights = tps.map(() => 1 / tps.length);
      }

      const scopedPath: string[] = [];
      let scopedRevenueMicros = 0n;
      let creditedWeight = 0;
      for (let i = 0; i < tps.length; i += 1) {
        const tp = tps[i]!;
        if (!isScopedTouchpoint(tp)) continue;
        scopedPath.push(`${tp.channel} (${tp.touchType})`);
        const w = weights[i] ?? 0;
        if (w <= 0) continue;

        const channelKey = JSON.stringify([tp.platform, tp.channel]);
        const cur = channelAgg.get(channelKey) ?? {
          channel: tp.channel,
          platform: tp.platform,
          orders: 0,
          revenueMicros: 0n,
          grossProfitMicros: 0n,
        };
        const weightBasis = BigInt(Math.round(w * 10_000));
        const creditedRevenue = (fxOrderRevenue * weightBasis) / 10_000n;
        cur.orders += w;
        cur.revenueMicros += creditedRevenue;
        cur.grossProfitMicros += (fxOrderProfit * weightBasis) / 10_000n;
        channelAgg.set(channelKey, cur);
        scopedRevenueMicros += creditedRevenue;
        creditedWeight += w;
      }

      if (!hasTouchScope || creditedWeight > 0) {
        const pathKey = JSON.stringify(scopedPath);
        const path = pathAgg.get(pathKey) ?? {
          path: scopedPath,
          orders: 0,
          revenueMicros: 0n,
        };
        path.orders += 1;
        path.revenueMicros += hasTouchScope ? scopedRevenueMicros : fxOrderRevenue;
        pathAgg.set(pathKey, path);
      }
    }

    const channels = Array.from(channelAgg.values())
      .map((agg) => {
        const spend = agg.platform ? (spendByPlatform.get(agg.platform) ?? 0n) : 0n;
        const grossMarginPct = computeMarginPct(agg.grossProfitMicros, agg.revenueMicros);
        return {
          channel: agg.channel,
          platform: agg.platform,
          attributedOrders: roundTo(agg.orders, 2),
          attributedRevenueMicros: agg.revenueMicros.toString(),
          grossProfitMicros: agg.grossProfitMicros.toString(),
          roas: agg.platform && spend > 0n ? computeRoas(agg.revenueMicros, spend) : null,
          poas: agg.platform && spend > 0n ? computePoas(agg.grossProfitMicros, spend) : null,
          breakEvenRoas: agg.revenueMicros > 0n ? computeBreakEvenRoas(grossMarginPct) : null,
        };
      })
      .sort((a, b) =>
        compareBigIntDesc(BigInt(a.attributedRevenueMicros), BigInt(b.attributedRevenueMicros)),
      );

    const topPaths = Array.from(pathAgg.values())
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 10)
      .map((p) => ({
        path: p.path,
        orders: p.orders,
        revenueMicros: p.revenueMicros.toString(),
      }));

    return {
      model: query.model,
      currency,
      channels,
      topPaths,
    };
  }

  async getProductsProfitability(
    query: ProductProfitabilityQuery,
  ): Promise<ProductsProfitabilityResponse> {
    const accounts = await this.repo.findAccounts({});
    const { from, to } = await this.resolvePeriod({
      compareTo: 'none',
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
    });
    const reportingTimezone = this.resolveReportingTimezone(accounts);
    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(from, to, reportingTimezone);

    const [products, orderItems, adLinks, adMetricRows] = await Promise.all([
      this.repo.findAllActiveProducts(),
      this.repo.findRecognizedOrderItemsInRange(startUtc, endUtc),
      this.repo.findAdProductLinks(),
      this.repo.findMetricDailyRows({ filter: {}, entityType: 'AD', from, to }),
    ]);

    const extraCurrencies = Array.from(
      new Set([...products.map((p) => p.currency), ...orderItems.map((i) => i.order.currency)]),
    );
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx({}, extraCurrencies, accounts);

    const adSpendByAdId = new Map<string, bigint>();
    for (const r of adMetricRows) {
      adSpendByAdId.set(
        r.entityId,
        (adSpendByAdId.get(r.entityId) ?? 0n) + toWorkspace(r.costMicros, r.currency),
      );
    }

    const skuMap = new Map<
      string,
      {
        productId: string | null;
        sku: string;
        name: string;
        stockQuantity: number;
        unitsSold: number;
        netRevenueMicros: bigint;
        cogsMicros: bigint;
        directAdSpendMicros: bigint;
        activeAdIds: Set<string>;
      }
    >();

    for (const p of products) {
      skuMap.set(p.sku, {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        stockQuantity: p.stockQuantity,
        unitsSold: 0,
        netRevenueMicros: 0n,
        cogsMicros: 0n,
        directAdSpendMicros: 0n,
        activeAdIds: new Set(),
      });
    }

    for (const li of orderItems) {
      let bucket = skuMap.get(li.sku);
      if (!bucket) {
        bucket = {
          productId: li.productId ?? li.product?.id ?? null,
          sku: li.sku,
          name: li.product?.name ?? li.name,
          stockQuantity: li.product?.stockQuantity ?? 0,
          unitsSold: 0,
          netRevenueMicros: 0n,
          cogsMicros: 0n,
          directAdSpendMicros: 0n,
          activeAdIds: new Set(),
        };
        skuMap.set(li.sku, bucket);
      }
      bucket.unitsSold += li.quantity;
      bucket.netRevenueMicros += toWorkspace(li.lineNetMicros, li.order.currency);
      bucket.cogsMicros += toWorkspace(li.lineCogsMicros, li.order.currency);
    }

    const linksByAdId = new Map<string, typeof adLinks>();
    for (const link of adLinks) {
      const list = linksByAdId.get(link.adId) ?? [];
      list.push(link);
      linksByAdId.set(link.adId, list);
    }

    for (const [adId, links] of linksByAdId.entries()) {
      const spend = adSpendByAdId.get(adId) ?? 0n;
      const perSkuSpend = links.length > 0 ? spend / BigInt(links.length) : 0n;
      for (const link of links) {
        let bucket = skuMap.get(link.sku);
        if (!bucket) {
          bucket = {
            productId: link.productId,
            sku: link.sku,
            name: link.product.name,
            stockQuantity: link.product.stockQuantity,
            unitsSold: 0,
            netRevenueMicros: 0n,
            cogsMicros: 0n,
            directAdSpendMicros: 0n,
            activeAdIds: new Set(),
          };
          skuMap.set(link.sku, bucket);
        }
        bucket.directAdSpendMicros += perSkuSpend;
        if (link.ad.status === 'ACTIVE') {
          bucket.activeAdIds.add(adId);
        }
      }
    }

    const items: ProductProfitabilityItem[] = Array.from(skuMap.values())
      .map((entry) => {
        const grossProfitMicros = entry.netRevenueMicros - entry.cogsMicros;
        const netProfitAfterAdsMicros = grossProfitMicros - entry.directAdSpendMicros;
        return {
          productId: entry.productId,
          sku: entry.sku,
          name: entry.name,
          currency,
          stockQuantity: entry.stockQuantity,
          unitsSold: entry.unitsSold,
          netRevenueMicros: entry.netRevenueMicros.toString(),
          cogsMicros: entry.cogsMicros.toString(),
          directAdSpendMicros: entry.directAdSpendMicros.toString(),
          grossProfitMicros: grossProfitMicros.toString(),
          netProfitAfterAdsMicros: netProfitAfterAdsMicros.toString(),
          activeAdsCount: entry.activeAdIds.size,
        };
      })
      .sort(
        (a, b) =>
          compareBigIntDesc(BigInt(a.netRevenueMicros), BigInt(b.netRevenueMicros)) ||
          compareBigIntDesc(BigInt(a.directAdSpendMicros), BigInt(b.directAdSpendMicros)) ||
          a.sku.localeCompare(b.sku),
      )
      .slice(0, query.limit);

    return {
      period: { from, to },
      currency,
      data: items,
    };
  }

  async getBudgetForecast(query: BudgetForecastQuery): Promise<BudgetForecastResponse> {
    const scopeFilter: MetricScopeFilter = {
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
    };
    const accounts = await this.repo.findAccounts(scopeFilter);
    const reportingTimezone = this.resolveReportingTimezone(accounts);
    const todayLocal = formatIsoDateInTz(new Date(), reportingTimezone);

    let yearMonth = query.yearMonth;
    if (!yearMonth) {
      const latestOverall = await this.repo.findLatestMetricDate(scopeFilter);
      yearMonth = latestOverall
        ? formatIsoDateUtc(latestOverall).slice(0, 7)
        : todayLocal.slice(0, 7);
    }

    const [yStr, mStr] = yearMonth.split('-');
    const year = Number.parseInt(yStr ?? '2026', 10);
    const month = Number.parseInt(mStr ?? '11', 10);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthStart = `${yearMonth}-01`;
    const monthEnd = `${yearMonth}-${String(daysInMonth).padStart(2, '0')}`;

    const latestInMonth = await this.repo.findLatestMetricDateInRange(
      scopeFilter,
      monthStart,
      monthEnd,
    );
    let asOfDate: string;
    if (latestInMonth) {
      asOfDate = formatIsoDateUtc(latestInMonth);
    } else if (yearMonth < todayLocal.slice(0, 7)) {
      asOfDate = monthEnd;
    } else if (yearMonth === todayLocal.slice(0, 7)) {
      asOfDate = todayLocal <= monthEnd ? todayLocal : monthEnd;
    } else {
      asOfDate = addDaysUtc(monthStart, -1);
    }

    const elapsedDays = asOfDate >= monthStart ? Number.parseInt(asOfDate.slice(8, 10), 10) : 0;
    const remainingDays = Math.max(0, daysInMonth - elapsedDays);
    const maStartDate = addDaysUtc(asOfDate, -13);
    const fetchFrom = elapsedDays > 0 ? (monthStart < maStartDate ? monthStart : maStartDate) : monthStart;

    const [budgetPlans, campaigns, metricRows, orders] = await Promise.all([
      this.repo.findBudgetPlansForMonth(yearMonth),
      this.repo.findCampaigns(scopeFilter),
      elapsedDays > 0
        ? this.repo.findMetricDailyRows({
            filter: scopeFilter,
            entityType: 'CAMPAIGN',
            from: fetchFrom,
            to: asOfDate,
          })
        : Promise.resolve([]),
      elapsedDays > 0
        ? (() => {
            const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(
              fetchFrom,
              asOfDate,
              reportingTimezone,
            );
            return this.repo.findOrdersWithTouchpoints(startUtc, endUtc);
          })()
        : Promise.resolve([]),
    ]);

    const extraCurrencies = Array.from(
      new Set([...budgetPlans.map((b) => b.currency), ...orders.map((o) => o.currency)]),
    );
    const { currency, accountCurrencyById, toWorkspace } = await this.resolveCurrencyAndFx(
      scopeFilter,
      extraCurrencies,
      accounts,
    );

    const scopedAccount = query.accountId
      ? accounts.find((a) => a.id === query.accountId)
      : undefined;
    const effectivePlatform = query.platform ?? scopedAccount?.platform ?? null;

    const exactPlan = query.accountId
      ? budgetPlans.find((b) => b.accountId === query.accountId)
      : query.platform
        ? budgetPlans.find((b) => b.platform === query.platform && b.accountId === null)
        : budgetPlans.find((b) => b.platform === null && b.accountId === null);

    const platformPlan = effectivePlatform
      ? budgetPlans.find((b) => b.platform === effectivePlatform && b.accountId === null)
      : undefined;
    const globalPlan = budgetPlans.find((b) => b.platform === null && b.accountId === null);

    const vatTaxPct = Number(
      exactPlan?.vatTaxPct ?? platformPlan?.vatTaxPct ?? globalPlan?.vatTaxPct ?? 0,
    );

    const activeCampaignDailySum = campaigns
      .filter((c) => c.status === 'ACTIVE')
      .reduce(
        (sum, c) =>
          sum + toWorkspace(c.dailyBudgetMicros ?? 0n, accountCurrencyById.get(c.accountId)),
        0n,
      );

    const monthlyBudgetMicros = exactPlan
      ? toWorkspace(exactPlan.monthlyBudgetMicros, exactPlan.currency)
      : activeCampaignDailySum * BigInt(daysInMonth);

    const byDateSpend = new Map<string, bigint>();
    for (const r of metricRows) {
      const dateIso = formatIsoDateUtc(r.date);
      byDateSpend.set(
        dateIso,
        (byDateSpend.get(dateIso) ?? 0n) + toWorkspace(r.costMicros, r.currency),
      );
    }

    const scopedCampaignIds = new Set(campaigns.map((c) => c.id));
    const isScoped = Boolean(query.platform || query.accountId);
    const byDateRev = new Map<string, bigint>();
    for (const o of orders) {
      if (o.status !== 'COMPLETED' && o.status !== 'PROCESSING') continue;
      if (isScoped) {
        const lastTp = o.touchpoints[o.touchpoints.length - 1];
        if (!lastTp) continue;
        if (query.platform && lastTp.platform !== query.platform) continue;
        if (query.accountId && (!lastTp.campaignId || !scopedCampaignIds.has(lastTp.campaignId))) {
          continue;
        }
      }
      const dateIso = formatIsoDateInTz(o.orderedAt, reportingTimezone);
      byDateRev.set(
        dateIso,
        (byDateRev.get(dateIso) ?? 0n) + toWorkspace(o.revenueMicros, o.currency),
      );
    }

    let spentToDateMicros = 0n;
    let mtdRevenueMicros = 0n;
    if (elapsedDays > 0) {
      for (const d of enumerateDatesUtc(monthStart, asOfDate)) {
        spentToDateMicros += byDateSpend.get(d) ?? 0n;
        mtdRevenueMicros += byDateRev.get(d) ?? 0n;
      }
    }

    const spentWithVatToDateMicros = applyVatMicros(spentToDateMicros, vatTaxPct);
    const expectedToDateMicros =
      elapsedDays > 0 ? (monthlyBudgetMicros * BigInt(elapsedDays)) / BigInt(daysInMonth) : 0n;
    const pacingRatio =
      expectedToDateMicros > 0n
        ? roundTo(Number(spentToDateMicros) / Number(expectedToDateMicros), 3)
        : 1;
    const pacingStatus: 'UNDER' | 'ON_TRACK' | 'OVER' =
      pacingRatio < 0.9 ? 'UNDER' : pacingRatio > 1.1 ? 'OVER' : 'ON_TRACK';

    const earliestMetricDate = Array.from(byDateSpend.keys()).sort()[0];
    const effectiveMaStart =
      earliestMetricDate && earliestMetricDate > maStartDate ? earliestMetricDate : maStartDate;
    const maDates =
      elapsedDays > 0 && effectiveMaStart <= asOfDate
        ? enumerateDatesUtc(effectiveMaStart, asOfDate)
        : [];
    const spendSeries = maDates.map((d) => Number(byDateSpend.get(d) ?? 0n));
    const revSeries = maDates.map((d) => Number(byDateRev.get(d) ?? 0n));
    const roasSeries = maDates.map((_, idx) =>
      spendSeries[idx]! > 0 ? revSeries[idx]! / spendSeries[idx]! : 0,
    );

    const windows = [3, 7, 14] as const;
    const spendMa = computeMovingAverages(spendSeries, windows);
    const revMa = computeMovingAverages(revSeries, windows);
    const roasMa = computeMovingAverages(roasSeries, windows);

    const movingAverages: MovingAveragesWindow[] = windows.map((w) => ({
      windowDays: w,
      avgDailySpendMicros: BigInt(Math.max(0, Math.round(spendMa[w] ?? 0))).toString(),
      avgDailyRevenueMicros: BigInt(Math.max(0, Math.round(revMa[w] ?? 0))).toString(),
      avgTrueRoas: roundTo(roasMa[w] ?? 0, 2),
    }));

    const dailyRunRateSpend = BigInt(Math.max(0, Math.round(spendMa[7] ?? 0)));
    const dailyRunRateRev = BigInt(Math.max(0, Math.round(revMa[7] ?? 0)));
    const projectedMonthEndSpendMicros =
      spentToDateMicros + dailyRunRateSpend * BigInt(remainingDays);
    const projectedMonthEndSpendWithVatMicros = applyVatMicros(
      projectedMonthEndSpendMicros,
      vatTaxPct,
    );
    const projectedMonthEndRevenueMicros =
      mtdRevenueMicros + dailyRunRateRev * BigInt(remainingDays);

    return {
      yearMonth,
      currency,
      daysInMonth,
      elapsedDays,
      remainingDays,
      monthlyBudgetMicros: monthlyBudgetMicros.toString(),
      vatTaxPct,
      spentToDateMicros: spentToDateMicros.toString(),
      spentWithVatToDateMicros: spentWithVatToDateMicros.toString(),
      expectedToDateMicros: expectedToDateMicros.toString(),
      pacingRatio,
      pacingStatus,
      projectedMonthEndSpendMicros: projectedMonthEndSpendMicros.toString(),
      projectedMonthEndSpendWithVatMicros: projectedMonthEndSpendWithVatMicros.toString(),
      projectedMonthEndRevenueMicros: projectedMonthEndRevenueMicros.toString(),
      movingAverages,
    };
  }

  async getCohorts(query: CohortLtvQuery): Promise<CohortLtvResponse> {
    const accounts = await this.repo.findAccounts({});
    const reportingTimezone = this.resolveReportingTimezone(accounts);

    let to = query.to;
    if (!to) {
      const latest = await this.repo.findLatestMetricDate({});
      to = latest ? formatIsoDateUtc(latest) : addDaysUtc(formatIsoDateUtc(new Date()), -1);
    }
    const toMonth = to.slice(0, 7);
    const fromMonthDefault = shiftYearMonth(toMonth, -(query.months - 1));
    const from = query.from ?? `${fromMonthDefault}-01`;
    const fromMonth = from.slice(0, 7);

    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(from, to, reportingTimezone);

    const [cohortOrders, periodOrders, campaignRows] = await Promise.all([
      this.repo.findCohortOrders(startUtc, endUtc),
      this.repo.findRecognizedOrdersInPeriod(startUtc, endUtc),
      this.repo.findMetricDailyRows({ filter: {}, entityType: 'CAMPAIGN', from, to }),
    ]);

    const extraCurrencies = Array.from(
      new Set([
        ...cohortOrders.map((o) => o.currency),
        ...periodOrders.map((o) => o.currency),
      ]),
    );
    const { currency, toWorkspace } = await this.resolveCurrencyAndFx({}, extraCurrencies, accounts);

    let totalAdSpendMicros = 0n;
    for (const r of campaignRows) {
      totalAdSpendMicros += toWorkspace(r.costMicros, r.currency);
    }

    const newOrdersInPeriod = periodOrders.filter((o) => o.isNewCustomer).length;
    const totalOrdersInPeriod = periodOrders.length;
    const newCustomerOrderSharePct =
      totalOrdersInPeriod > 0 ? roundTo((newOrdersInPeriod / totalOrdersInPeriod) * 100, 1) : 0;

    const cohortMap = new Map<
      string,
      {
        customerOrderCounts: Map<string, number>;
        repeatFlaggedCustomers: Set<string>;
        newOrdersCount: number;
        repeatOrdersCount: number;
        cumulativeNetRevenueMicros: bigint;
        cumulativeGrossProfitMicros: bigint;
        revenueByOffset: Map<number, bigint>;
      }
    >();

    for (const order of cohortOrders) {
      const firstAt = order.customer.firstOrderAt ?? order.orderedAt;
      const cohortMonth = formatIsoDateInTz(firstAt, reportingTimezone).slice(0, 7);
      if (cohortMonth < fromMonth || cohortMonth > toMonth) continue;

      const orderMonth = formatIsoDateInTz(order.orderedAt, reportingTimezone).slice(0, 7);
      const offset = Math.max(0, monthDiff(cohortMonth, orderMonth));

      let bucket = cohortMap.get(cohortMonth);
      if (!bucket) {
        bucket = {
          customerOrderCounts: new Map(),
          repeatFlaggedCustomers: new Set(),
          newOrdersCount: 0,
          repeatOrdersCount: 0,
          cumulativeNetRevenueMicros: 0n,
          cumulativeGrossProfitMicros: 0n,
          revenueByOffset: new Map(),
        };
        cohortMap.set(cohortMonth, bucket);
      }

      bucket.customerOrderCounts.set(
        order.customerId,
        (bucket.customerOrderCounts.get(order.customerId) ?? 0) + 1,
      );
      if (!order.isNewCustomer || offset > 0) {
        bucket.repeatFlaggedCustomers.add(order.customerId);
        bucket.repeatOrdersCount += 1;
      } else {
        bucket.newOrdersCount += 1;
      }

      const fxRev = toWorkspace(order.revenueMicros, order.currency);
      const fxGp = toWorkspace(order.grossProfitMicros, order.currency);
      bucket.cumulativeNetRevenueMicros += fxRev;
      bucket.cumulativeGrossProfitMicros += fxGp;
      bucket.revenueByOffset.set(offset, (bucket.revenueByOffset.get(offset) ?? 0n) + fxRev);
    }

    const sortedCohortMonths = Array.from(cohortMap.keys())
      .sort((a, b) => a.localeCompare(b))
      .slice(-query.months);

    let totalCustomers = 0;
    let totalRepeatCustomers = 0;
    let totalCohortGpMicros = 0n;
    let weightedAgeDaysSum = 0;

    const cohorts: CohortRetentionRow[] = sortedCohortMonths.map((cohortMonth) => {
      const b = cohortMap.get(cohortMonth)!;
      const customersCount = b.customerOrderCounts.size;
      let repeatCustomersInCohort = 0;
      for (const [custId, count] of b.customerOrderCounts.entries()) {
        if (count >= 2 || b.repeatFlaggedCustomers.has(custId)) {
          repeatCustomersInCohort += 1;
        }
      }
      totalCustomers += customersCount;
      totalRepeatCustomers += repeatCustomersInCohort;
      totalCohortGpMicros += b.cumulativeGrossProfitMicros;
      const obsDays = Math.max(30, daysInclusive(`${cohortMonth}-01`, to));
      weightedAgeDaysSum += obsDays * customersCount;

      const revenueByMonthOffset: Record<string, string> = {};
      for (const reqOffset of [0, 1, 2, 3, 6]) {
        revenueByMonthOffset[`+${reqOffset}m`] = (
          b.revenueByOffset.get(reqOffset) ?? 0n
        ).toString();
      }
      for (const [offset, rev] of b.revenueByOffset.entries()) {
        revenueByMonthOffset[`+${offset}m`] = rev.toString();
      }

      const repeatRatePct =
        customersCount > 0 ? roundTo((repeatCustomersInCohort / customersCount) * 100, 1) : 0;
      const ltvGrossProfitMicros =
        customersCount > 0 ? b.cumulativeGrossProfitMicros / BigInt(customersCount) : 0n;

      return {
        cohortMonth,
        customersCount,
        newOrdersCount: b.newOrdersCount,
        repeatOrdersCount: b.repeatOrdersCount,
        repeatRatePct,
        cumulativeNetRevenueMicros: b.cumulativeNetRevenueMicros.toString(),
        cumulativeGrossProfitMicros: b.cumulativeGrossProfitMicros.toString(),
        ltvGrossProfitMicros: ltvGrossProfitMicros.toString(),
        revenueByMonthOffset,
      };
    });

    const repeatCustomerRatePct =
      totalCustomers > 0 ? roundTo((totalRepeatCustomers / totalCustomers) * 100, 1) : 0;
    const averageLtvGrossProfitMicros =
      totalCustomers > 0 ? totalCohortGpMicros / BigInt(totalCustomers) : 0n;
    const blendedNcacMicros =
      newOrdersInPeriod > 0 ? totalAdSpendMicros / BigInt(newOrdersInPeriod) : 0n;
    const ltvToCacRatio =
      blendedNcacMicros > 0n
        ? roundTo(Number(averageLtvGrossProfitMicros) / Number(blendedNcacMicros), 2)
        : null;
    const avgObservationDays = totalCustomers > 0 ? weightedAgeDaysSum / totalCustomers : 30;
    const estimatedPaybackDays =
      blendedNcacMicros > 0n && averageLtvGrossProfitMicros > 0n
        ? Math.max(
            1,
            Math.round(
              (Number(blendedNcacMicros) / Number(averageLtvGrossProfitMicros)) *
                avgObservationDays,
            ),
          )
        : null;

    return {
      currency,
      summary: {
        totalCustomers,
        newCustomerOrderSharePct,
        repeatCustomerRatePct,
        averageLtvGrossProfitMicros: averageLtvGrossProfitMicros.toString(),
        blendedNcacMicros: blendedNcacMicros.toString(),
        ltvToCacRatio,
        estimatedPaybackDays,
      },
      cohorts,
    };
  }
}
