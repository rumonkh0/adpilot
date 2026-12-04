import { createMoney } from '@adpilot/shared';
import { NotSupportedError } from '../../common/errors/adpilot.error';
import { generateMockDataset } from './generator/mock-dataset';
import {
  DEFAULT_MOCK_DAYS,
  DEFAULT_MOCK_END_DATE,
  DEFAULT_MOCK_SEED,
  MOCK_ACCOUNTS,
  PLANTED_STORIES,
} from './generator/planted-stories';
import { MockAdapter } from './mock.adapter';

describe('Mock Data Generator & MockAdapter (M2)', () => {
  const dataset = generateMockDataset(
    DEFAULT_MOCK_SEED,
    DEFAULT_MOCK_END_DATE,
    DEFAULT_MOCK_DAYS,
  );

  describe('Determinism & Volume', () => {
    it('generates identical data for the same seed', () => {
      const repeat = generateMockDataset(
        DEFAULT_MOCK_SEED,
        DEFAULT_MOCK_END_DATE,
        DEFAULT_MOCK_DAYS,
      );

      expect(repeat.dates).toEqual(dataset.dates);
      expect(repeat.googleStructure.campaigns).toEqual(dataset.googleStructure.campaigns);
      expect(repeat.metaStructure.campaigns).toEqual(dataset.metaStructure.campaigns);
      expect(repeat.googleMetrics[0]).toEqual(dataset.googleMetrics[0]);
      expect(repeat.googleMetrics[repeat.googleMetrics.length - 1]).toEqual(
        dataset.googleMetrics[dataset.googleMetrics.length - 1],
      );
      expect(repeat.orders[0]).toEqual(dataset.orders[0]);
      expect(repeat.orders.length).toBe(dataset.orders.length);
    });

    it('matches expected MVP scale across 12 months', () => {
      expect(dataset.dates).toHaveLength(365);
      expect(dataset.googleStructure.campaigns).toHaveLength(8);
      expect(dataset.metaStructure.campaigns).toHaveLength(10);
      expect(
        dataset.googleStructure.creatives.length + dataset.metaStructure.creatives.length,
      ).toBeGreaterThanOrEqual(30);
      expect(dataset.googleSearchTerms.length).toBeGreaterThanOrEqual(2000);
      expect(dataset.orders.length).toBeGreaterThanOrEqual(18000);
      expect(dataset.customers.length).toBeGreaterThanOrEqual(9000);
    });

    it('satisfies I3 (clicks <= impressions), I4 (money >= 0), and I11 (IS in [0, 1]) for all rows', () => {
      const allMetrics = [...dataset.googleMetrics, ...dataset.metaMetrics];
      for (const row of allMetrics) {
        expect(row.impressions).toBeGreaterThanOrEqual(0);
        expect(row.clicks).toBeGreaterThanOrEqual(0);
        expect(row.clicks).toBeLessThanOrEqual(row.impressions);
        expect(row.costMicros).toBeGreaterThanOrEqual(0n);
        expect(row.conversionValueMicros).toBeGreaterThanOrEqual(0n);

        if (row.impressionShare !== null && row.impressionShare !== undefined) {
          const v = Number(row.impressionShare);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        if (row.lostIsBudget !== null && row.lostIsBudget !== undefined) {
          const v = Number(row.lostIsBudget);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        if (row.lostIsRank !== null && row.lostIsRank !== undefined) {
          const v = Number(row.lostIsRank);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }

      for (const b of [...dataset.googleBreakdowns, ...dataset.metaBreakdowns]) {
        expect(b.clicks).toBeLessThanOrEqual(b.impressions);
        expect(b.costMicros).toBeGreaterThanOrEqual(0n);
      }

      for (const st of dataset.googleSearchTerms) {
        expect(st.clicks).toBeLessThanOrEqual(st.impressions);
        expect(st.costMicros).toBeGreaterThanOrEqual(0n);
      }
    });
  });

  describe('Planted Stories (all 5 provable)', () => {
    it('Story 1: Meta creative "Reel - Summer Hook v2" fatigues over trailing 14 days (frequency ↑, CTR ↓)', () => {
      const trailing14Dates = new Set(dataset.dates.slice(-14));
      const rows = dataset.metaMetrics
        .filter(
          (r) =>
            r.entityType === 'AD' &&
            r.entityExternalId === PLANTED_STORIES.FATIGUED_AD_EXTERNAL_ID &&
            trailing14Dates.has(r.date),
        )
        .sort((a, b) => a.date.localeCompare(b.date));

      expect(rows).toHaveLength(14);
      const first = rows[0]!;
      const last = rows[rows.length - 1]!;

      const startFreq = Number(first.frequency);
      const endFreq = Number(last.frequency);
      const startCtr = first.clicks / first.impressions;
      const endCtr = last.clicks / last.impressions;

      expect(startFreq).toBeLessThan(2.2);
      expect(endFreq).toBeGreaterThan(4.4);
      expect(endFreq - startFreq).toBeGreaterThan(2.2);
      expect(endCtr).toBeLessThan(startCtr * 0.55);
    });

    it('Story 2: Google "Brand - Search" loses high impression share due to budget', () => {
      const trailing30Dates = new Set(dataset.dates.slice(-30));
      const rows = dataset.googleMetrics.filter(
        (r) =>
          r.entityType === 'CAMPAIGN' &&
          r.entityExternalId === PLANTED_STORIES.BUDGET_LIMITED_CAMPAIGN_EXTERNAL_ID &&
          trailing30Dates.has(r.date),
      );

      expect(rows).toHaveLength(30);
      const avgLostBudget =
        rows.reduce((sum, r) => sum + Number(r.lostIsBudget ?? 0), 0) / rows.length;
      const avgLostRank =
        rows.reduce((sum, r) => sum + Number(r.lostIsRank ?? 0), 0) / rows.length;

      const totalCost = rows.reduce((sum, r) => sum + r.costMicros, 0n);
      const totalVal = rows.reduce((sum, r) => sum + r.conversionValueMicros, 0n);
      const roas = Number(totalVal) / Number(totalCost);

      expect(avgLostBudget).toBeGreaterThan(0.28);
      expect(avgLostBudget).toBeGreaterThan(avgLostRank * 2.5);
      expect(roas).toBeGreaterThan(4.5);
    });

    it('Story 3: Batch of irrelevant Google search terms burns significant spend with 0 conversions', () => {
      const wasteByTerm = new Map<string, { costMicros: bigint; conversions: number }>();
      for (const row of dataset.googleSearchTerms) {
        const entry = wasteByTerm.get(row.term) ?? { costMicros: 0n, conversions: 0 };
        entry.costMicros += row.costMicros;
        entry.conversions += Number(row.conversions);
        wasteByTerm.set(row.term, entry);
      }

      const wastedTerms = Array.from(wasteByTerm.entries()).filter(
        ([, agg]) => agg.conversions === 0 && agg.costMicros >= 5_000_000n,
      );
      const totalWasteMicros = wastedTerms.reduce((sum, [, agg]) => sum + agg.costMicros, 0n);

      expect(wastedTerms.length).toBeGreaterThanOrEqual(25);
      expect(totalWasteMicros).toBeGreaterThan(500_000_000n); // > $500 wasted
    });

    it('Story 4: Tracking broken day has 0 platform conversions while clicks and actual orders remain normal', () => {
      const brokenDate = PLANTED_STORIES.TRACKING_BROKEN_DATE;
      const platformRows = [...dataset.googleMetrics, ...dataset.metaMetrics].filter(
        (r) => r.entityType === 'CAMPAIGN' && r.date === brokenDate,
      );

      expect(platformRows).toHaveLength(18);
      const totalClicks = platformRows.reduce((sum, r) => sum + r.clicks, 0);
      const totalConversions = platformRows.reduce((sum, r) => sum + Number(r.conversions), 0);
      const totalValue = platformRows.reduce((sum, r) => sum + r.conversionValueMicros, 0n);

      expect(totalClicks).toBeGreaterThan(500);
      expect(totalConversions).toBe(0);
      expect(totalValue).toBe(0n);

      // Actual first-party orders still occurred normally on the broken tracking day
      const actualOrders = dataset.orders.filter((o) => o.orderedAt.startsWith(brokenDate));
      expect(actualOrders.length).toBeGreaterThanOrEqual(40);
    });

    it('Story 5: Google and Meta both claim overlapping orders on double-claim spike day', () => {
      const spikeDate = PLANTED_STORIES.DOUBLE_CLAIM_SPIKE_DATE;
      const spikeOrders = dataset.orders.filter((o) => o.orderedAt.startsWith(spikeDate));

      const doubleClaimed = spikeOrders.filter((o) => {
        const platforms = new Set(o.touchpoints.map((tp) => tp.platform).filter(Boolean));
        return platforms.has('GOOGLE') && platforms.has('META');
      });

      expect(doubleClaimed.length).toBeGreaterThanOrEqual(40);
    });

    it('Story 6: False Winner Meta campaign has >3.8x platform ROAS but ~44% cancels/refunds & adExternalId links', () => {
      const trailing30Dates = new Set(dataset.dates.slice(-30));
      const metrics = dataset.metaMetrics.filter(
        (r) =>
          r.entityType === 'CAMPAIGN' &&
          r.entityExternalId === PLANTED_STORIES.FALSE_WINNER_CAMPAIGN_EXTERNAL_ID &&
          trailing30Dates.has(r.date),
      );
      expect(metrics).toHaveLength(30);
      const totalCost = metrics.reduce((sum, r) => sum + r.costMicros, 0n);
      const totalVal = metrics.reduce((sum, r) => sum + r.conversionValueMicros, 0n);
      const platformRoas = Number(totalVal) / Number(totalCost);
      expect(platformRoas).toBeGreaterThan(3.8);

      const cmpOrders = dataset.orders.filter((o) =>
        o.touchpoints.some(
          (tp) => tp.campaignExternalId === PLANTED_STORIES.FALSE_WINNER_CAMPAIGN_EXTERNAL_ID,
        ),
      );
      expect(cmpOrders.length).toBeGreaterThanOrEqual(1000);
      const failedCount = cmpOrders.filter(
        (o) => o.status === 'CANCELLED' || o.status === 'REFUNDED',
      ).length;
      const cancelRate = failedCount / cmpOrders.length;
      expect(cancelRate).toBeGreaterThan(0.4);
      expect(cancelRate).toBeLessThan(0.5);
      expect(
        cmpOrders.every((o) => o.touchpoints.every((tp) => Boolean(tp.adExternalId))),
      ).toBe(true);
    });
  });

  describe('MockAdapter Contract & Stateful Writes', () => {
    it('enforces NotSupportedError for Google-only features on MetaAdapter', async () => {
      const metaAdapter = new MockAdapter('META', dataset);

      await expect(
        metaAdapter.fetchSearchTerms({
          accountExternalId: MOCK_ACCOUNTS.META_EXTERNAL_ID,
          from: '2026-11-01',
          to: '2026-11-29',
        }),
      ).rejects.toThrow(NotSupportedError);

      await expect(
        metaAdapter.fetchAuctionInsights({
          accountExternalId: MOCK_ACCOUNTS.META_EXTERNAL_ID,
          from: '2026-11-01',
          to: '2026-11-29',
        }),
      ).rejects.toThrow(NotSupportedError);

      await expect(
        metaAdapter.addNegativeKeywords(
          {
            platform: 'META',
            accountExternalId: MOCK_ACCOUNTS.META_EXTERNAL_ID,
            entityType: 'CAMPAIGN',
            externalId: 'meta-cmp-01',
          },
          [{ text: 'free', matchType: 'PHRASE' }],
        ),
      ).rejects.toThrow(NotSupportedError);
    });

    it('validates Google RSA drafts without side effects and creates campaigns strictly PAUSED', async () => {
      const googleAdapter = new MockAdapter('GOOGLE', dataset);
      const before = await googleAdapter.listStructure(MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID);

      // Invalid RSA headline (>30 chars)
      const invalidRes = await googleAdapter.validateDraft({
        accountExternalId: MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID,
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Bad RSA Test',
          dailyBudgetMicros: '20000000',
          adGroups: [
            {
              ads: [
                {
                  type: 'RSA',
                  headlines: [
                    'This headline is way longer than thirty characters allowed by Google',
                    'Short 2',
                    'Short 3',
                  ],
                  descriptions: ['Desc 1', 'Desc 2'],
                },
              ],
            },
          ],
        },
      });
      expect(invalidRes.valid).toBe(false);
      expect(invalidRes.errors.some((e) => e.code === 'RSA_HEADLINE_LENGTH')).toBe(true);

      // Verify validateDraft caused zero mutations
      const afterValidate = await googleAdapter.listStructure(MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID);
      expect(afterValidate.campaigns).toHaveLength(before.campaigns.length);

      // Valid campaign draft -> created PAUSED
      const createdRef = await googleAdapter.createCampaign({
        accountExternalId: MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID,
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Winter Promo - Search',
          dailyBudgetMicros: '25000000',
          currency: 'USD',
          adGroups: [
            {
              ads: [
                {
                  type: 'RSA',
                  headlines: ['Winter Sale', 'Up to 40% Off', 'Free Delivery'],
                  descriptions: ['Shop warm jackets today.', 'Fast express shipping.'],
                },
              ],
            },
          ],
        },
      });

      const afterCreate = await googleAdapter.listStructure(MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID);
      const createdCampaign = afterCreate.campaigns.find(
        (c) => c.externalId === createdRef.externalId,
      );
      expect(createdCampaign).toBeDefined();
      expect(createdCampaign?.status).toBe('PAUSED');
      expect(createdCampaign?.dailyBudgetMicros).toBe(25_000_000n);

      // Stateful budget & status updates
      await googleAdapter.updateBudget(createdRef, createMoney(30_000_000n, 'USD'));
      await googleAdapter.setStatus(createdRef, 'ACTIVE');

      const afterUpdate = await googleAdapter.listStructure(MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID);
      const updated = afterUpdate.campaigns.find((c) => c.externalId === createdRef.externalId);
      expect(updated?.status).toBe('ACTIVE');
      expect(updated?.dailyBudgetMicros).toBe(30_000_000n);

      // Healthy connection report in demo mode
      const health = await googleAdapter.checkConnection();
      expect(health.status).toBe('HEALTHY');
      expect(health.checks.every((c) => c.ok)).toBe(true);
    });
  });
});
