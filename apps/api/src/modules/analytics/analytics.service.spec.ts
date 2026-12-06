import { AdAccount, BudgetPlan, Campaign, MetricDaily, Order } from '@prisma/client';
import { AnalyticsRepository } from './analytics.repository';
import { AnalyticsService } from './analytics.service';

function makeAccount(): AdAccount {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    connectionId: '00000000-0000-4000-8000-000000000002',
    platform: 'META',
    externalId: 'act_1',
    name: 'Meta Account',
    currency: 'USD',
    timezone: 'Asia/Dhaka',
    status: 'ACTIVE',
    managerId: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

describe('AnalyticsService M4-3 Mid-Month Forecast & VAT Unit Tests', () => {
  it('computes MTD pacing, VAT application, 3/7/14-day moving averages, and 7-day run-rate projections accurately', async () => {
    const mockAccount = makeAccount();
    const dates = Array.from({ length: 10 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      return `2026-09-${day}`;
    });

    // Days 1..10: $100/day spend ($100,000,000 micros), $300/day net recognized revenue ($300,000,000 micros)
    const metricRows = dates.map((d, idx) => ({
      id: `m-${idx}`,
      accountId: mockAccount.id,
      platform: 'META',
      entityType: 'CAMPAIGN',
      entityId: '00000000-0000-4000-8000-000000000010',
      campaignId: '00000000-0000-4000-8000-000000000010',
      date: new Date(`${d}T00:00:00.000Z`),
      currency: 'USD',
      impressions: 10_000,
      clicks: 200,
      costMicros: 100_000_000n,
      conversions: '3.0000',
      conversionValueMicros: 350_000_000n,
      reach: 8000,
      frequency: '1.25',
      videoViews3s: null,
      thruPlays: null,
      videoP25: null,
      videoP50: null,
      videoP75: null,
      videoP100: null,
      impressionShare: null,
      lostIsBudget: null,
      lostIsRank: null,
      syncedAt: new Date(),
    })) as unknown as MetricDaily[];

    const orders = dates.map((d, idx) => ({
      id: `o-${idx}`,
      externalId: `ord-${idx}`,
      customerId: '00000000-0000-4000-8000-000000000099',
      orderedAt: new Date(`${d}T12:00:00+06:00`),
      status: 'COMPLETED',
      grossRevenueMicros: 300_000_000n,
      discountMicros: 0n,
      shippingChargedMicros: 0n,
      taxMicros: 0n,
      refundedMicros: 0n,
      revenueMicros: 300_000_000n,
      currency: 'USD',
      cogsMicros: 180_000_000n,
      isEstimatedCogs: false,
      shippingCostMicros: 0n,
      paymentFeeMicros: 0n,
      grossProfitMicros: 120_000_000n,
      isNewCustomer: true,
      utmSource: 'meta',
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
      utmTerm: null,
      gclid: null,
      fbclid: null,
      landingPage: null,
      touchpoints: [],
    })) as unknown as Array<Order & { touchpoints: [] }>;

    const budgetPlan = {
      id: '00000000-0000-4000-8000-000000000050',
      yearMonth: '2026-09',
      platform: null,
      accountId: null,
      currency: 'USD',
      monthlyBudgetMicros: 3_000_000_000n, // $3,000 / 30 days = $100/day
      targetMarginPct: '35.00',
      vatTaxPct: '15.00',
      defaultShippingCostMicros: 0n,
      paymentGatewayFeePct: '0.00',
      updatedAt: new Date(),
    } as unknown as BudgetPlan;

    const repo = {
      findAccounts: jest.fn().mockResolvedValue([mockAccount]),
      findLatestMetricDateInRange: jest
        .fn()
        .mockResolvedValue(new Date('2026-09-10T00:00:00.000Z')),
      findBudgetPlansForMonth: jest.fn().mockResolvedValue([budgetPlan]),
      findCampaigns: jest.fn().mockResolvedValue([] as Campaign[]),
      findMetricDailyRows: jest.fn().mockResolvedValue(metricRows),
      findOrdersWithTouchpoints: jest.fn().mockResolvedValue(orders),
      findExchangeRates: jest.fn().mockResolvedValue([]),
    } as unknown as AnalyticsRepository;

    const service = new AnalyticsService(repo);
    const forecast = await service.getBudgetForecast({ yearMonth: '2026-09' });

    expect(forecast.yearMonth).toBe('2026-09');
    expect(forecast.daysInMonth).toBe(30);
    expect(forecast.elapsedDays).toBe(10);
    expect(forecast.remainingDays).toBe(20);
    expect(forecast.vatTaxPct).toBe(15);

    // 10 days * $100 = $1,000 spent; +15% VAT = $1,150
    expect(forecast.spentToDateMicros).toBe('1000000000');
    expect(forecast.spentWithVatToDateMicros).toBe('1150000000');
    expect(forecast.expectedToDateMicros).toBe('1000000000');
    expect(forecast.pacingRatio).toBe(1);
    expect(forecast.pacingStatus).toBe('ON_TRACK');

    // 7-day run rate = $100/day spend, $300/day rev -> remaining 20 days adds $2,000 spend & $6,000 rev
    expect(forecast.projectedMonthEndSpendMicros).toBe('3000000000');
    expect(forecast.projectedMonthEndSpendWithVatMicros).toBe('3450000000');
    expect(forecast.projectedMonthEndRevenueMicros).toBe('9000000000');

    expect(forecast.movingAverages).toEqual([
      {
        windowDays: 3,
        avgDailySpendMicros: '100000000',
        avgDailyRevenueMicros: '300000000',
        avgTrueRoas: 3,
      },
      {
        windowDays: 7,
        avgDailySpendMicros: '100000000',
        avgDailyRevenueMicros: '300000000',
        avgTrueRoas: 3,
      },
      {
        windowDays: 14,
        avgDailySpendMicros: '100000000',
        avgDailyRevenueMicros: '300000000',
        avgTrueRoas: 3,
      },
    ]);
  });

  it('converts mixed BDT+USD rows in getBreakdown, avoids summing non-additive Meta reach across days, and decays TIME_DECAY attribution by elapsed time', async () => {
    const usdAcc = makeAccount();
    const bdtAcc: AdAccount = {
      ...usdAcc,
      id: '00000000-0000-4000-8000-000000000003',
      externalId: 'act_2',
      name: 'BDT Meta Account',
      currency: 'BDT',
    };

    const breakdownRows = [
      {
        id: 'b-1',
        accountId: usdAcc.id,
        platform: 'META',
        entityType: 'CAMPAIGN',
        entityId: 'cmp-usd',
        campaignId: 'cmp-usd',
        date: new Date('2026-09-10T00:00:00.000Z'),
        breakdownType: 'DEVICE',
        breakdownValue: 'mobile',
        impressions: 1000,
        clicks: 50,
        costMicros: 10_000_000n, // $10 USD
        conversions: '1.0000',
        conversionValueMicros: 30_000_000n, // $30 USD
      },
      {
        id: 'b-2',
        accountId: bdtAcc.id,
        platform: 'META',
        entityType: 'CAMPAIGN',
        entityId: 'cmp-bdt',
        campaignId: 'cmp-bdt',
        date: new Date('2026-09-10T00:00:00.000Z'),
        breakdownType: 'DEVICE',
        breakdownValue: 'mobile',
        impressions: 1000,
        clicks: 50,
        costMicros: 1_200_000_000n, // 1,200 BDT = $10 USD at 120 BDT/USD
        conversions: '1.0000',
        conversionValueMicros: 3_600_000_000n, // 3,600 BDT = $30 USD
      },
    ];

    const multiDayRows = [
      {
        id: 'm-1',
        accountId: usdAcc.id,
        platform: 'META',
        entityType: 'CAMPAIGN',
        entityId: 'cmp-usd',
        campaignId: 'cmp-usd',
        date: new Date('2026-09-09T00:00:00.000Z'),
        currency: 'USD',
        impressions: 1000,
        clicks: 20,
        costMicros: 10_000_000n,
        conversions: '1.0000',
        conversionValueMicros: 20_000_000n,
        reach: 800,
        frequency: '1.25',
        videoViews3s: null,
        thruPlays: null,
        videoP25: null,
        videoP50: null,
        videoP75: null,
        videoP100: null,
        impressionShare: null,
        lostIsBudget: null,
        lostIsRank: null,
        syncedAt: new Date(),
      },
      {
        id: 'm-2',
        accountId: usdAcc.id,
        platform: 'META',
        entityType: 'CAMPAIGN',
        entityId: 'cmp-usd-2',
        campaignId: 'cmp-usd-2',
        date: new Date('2026-09-09T00:00:00.000Z'),
        currency: 'USD',
        impressions: 1000,
        clicks: 20,
        costMicros: 10_000_000n,
        conversions: '1.0000',
        conversionValueMicros: 20_000_000n,
        reach: 900,
        frequency: '1.10',
        videoViews3s: null,
        thruPlays: null,
        videoP25: null,
        videoP50: null,
        videoP75: null,
        videoP100: null,
        impressionShare: null,
        lostIsBudget: null,
        lostIsRank: null,
        syncedAt: new Date(),
      },
    ] as unknown as MetricDaily[];

    const orderWithTouches = {
      id: 'ord-td-1',
      externalId: 'ord-td-1',
      customerId: 'cust-1',
      orderedAt: new Date('2026-09-10T12:00:00.000Z'),
      status: 'COMPLETED',
      grossRevenueMicros: 300_000_000n,
      discountMicros: 0n,
      shippingChargedMicros: 0n,
      taxMicros: 0n,
      refundedMicros: 0n,
      revenueMicros: 300_000_000n,
      currency: 'USD',
      cogsMicros: 150_000_000n,
      isEstimatedCogs: false,
      shippingCostMicros: 0n,
      paymentFeeMicros: 0n,
      grossProfitMicros: 150_000_000n,
      isNewCustomer: true,
      touchpoints: [
        {
          id: 'tp-1',
          orderId: 'ord-td-1',
          channel: 'google_ads',
          platform: 'GOOGLE',
          campaignId: null,
          adId: null,
          touchType: 'CLICK',
          touchedAt: new Date('2026-09-03T12:00:00.000Z'), // 7 days ago -> 0.5 weight
          position: 0,
        },
        {
          id: 'tp-2',
          orderId: 'ord-td-1',
          channel: 'meta_ads',
          platform: 'META',
          campaignId: null,
          adId: null,
          touchType: 'CLICK',
          touchedAt: new Date('2026-09-10T12:00:00.000Z'), // 0 days ago -> 1.0 weight (2x older touch)
          position: 1,
        },
      ],
    } as unknown as Order & { touchpoints: Array<Record<string, unknown>> };

    const repo = {
      findAccounts: jest.fn().mockResolvedValue([usdAcc, bdtAcc]),
      findExchangeRates: jest.fn().mockResolvedValue([
        {
          id: 'fx-1',
          fromCurrency: 'USD',
          toCurrency: 'BDT',
          rateMicros: 120_000_000n,
          updatedAt: new Date(),
        },
      ]),
      findBreakdownRows: jest.fn().mockResolvedValue(breakdownRows),
      findMetricDailyRows: jest
        .fn()
        .mockResolvedValueOnce([multiDayRows[0]])
        .mockResolvedValueOnce(multiDayRows)
        .mockResolvedValue([]),
      findAnnotations: jest.fn().mockResolvedValue([]),
      findOrdersWithTouchpoints: jest.fn().mockResolvedValue([orderWithTouches]),
    } as unknown as AnalyticsRepository;

    const service = new AnalyticsService(repo);

    // 1. FX conversion in getBreakdown ($10 + 1200 BDT * floor(1e12 / 120e6)/1e6 = $10 + $9.9996 = $19.9996)
    const bd = await service.getBreakdown({
      type: 'device',
      metric: 'costMicros',
      from: '2026-09-10',
      to: '2026-09-10',
      compareTo: 'none',
    });
    expect(bd.currency).toBe('USD');
    expect(bd.rows[0]?.costMicros).toBe('19999600');
    expect(bd.rows[0]?.conversionValueMicros).toBe('59998800');

    // 2. Non-additive reach in getTimeseries (1 row in bucket = exact reach; >1 Meta rows on same day = null)
    const tsSingleRow = await service.getTimeseries({
      entityType: 'CAMPAIGN',
      groupBy: 'platform',
      from: '2026-09-09',
      to: '2026-09-09',
      compareTo: 'none',
    });
    expect(tsSingleRow.series[0]?.reach).toBe(800);

    const tsTwoRowsSameDay = await service.getTimeseries({
      entityType: 'CAMPAIGN',
      groupBy: 'none',
      from: '2026-09-09',
      to: '2026-09-09',
      compareTo: 'none',
    });
    expect(tsTwoRowsSameDay.series[0]?.reach).toBeNull();

    // 3. TIME_DECAY attribution uses 7-day half-life from touchedAt (weights 1/3 vs 2/3 -> $100 vs $200)
    const attr = await service.getAttribution({
      model: 'TIME_DECAY',
      from: '2026-09-01',
      to: '2026-09-10',
      compareTo: 'none',
    });
    const metaCh = attr.channels.find((c) => c.channel === 'meta_ads');
    const googleCh = attr.channels.find((c) => c.channel === 'google_ads');
    expect(metaCh?.attributedOrders).toBe(0.67);
    expect(googleCh?.attributedOrders).toBe(0.33);
    expect(metaCh?.attributedRevenueMicros).toBe('200010000');
    expect(googleCh?.attributedRevenueMicros).toBe('99990000');

    const scoped = await service.getAttribution({
      model: 'LINEAR',
      platform: 'GOOGLE',
      from: '2026-09-01',
      to: '2026-09-10',
      compareTo: 'none',
    });
    expect(scoped.channels.map((channel) => channel.platform)).toEqual(['GOOGLE']);
    expect(scoped.topPaths).toEqual([{
      path: ['google_ads (CLICK)'],
      orders: 1,
      revenueMicros: '150000000',
    }]);
  });
});
