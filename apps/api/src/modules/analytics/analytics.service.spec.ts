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
});
