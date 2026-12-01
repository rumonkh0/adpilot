import { FunnelStepInputRow, SeoKeywordInputRow } from '@adpilot/shared';
import { enumerateDatesUtc } from '../../../common/dates/date.utils';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates deterministic GA4-style website funnel data with a planted mobile
 * checkout drop-off story on Meta traffic (`/winter-drop`) so both
 * `/analytics/funnel` and `/ai/recommendations` surface actionable insights.
 */
export function generateDemoFunnelSteps(from: string, to: string, seed = 20261201): FunnelStepInputRow[] {
  const rand = mulberry32(seed);
  const dates = enumerateDatesUtc(from, to);
  const rows: FunnelStepInputRow[] = [];

  const cohorts = [
    { source: 'google_ads', device: 'desktop', landingPage: '/shop/best-sellers', baseVisits: 420, checkoutRate: 0.62, purchaseRate: 0.68 },
    { source: 'google_ads', device: 'mobile', landingPage: '/shop/best-sellers', baseVisits: 510, checkoutRate: 0.54, purchaseRate: 0.58 },
    { source: 'meta_ads', device: 'desktop', landingPage: '/winter-drop', baseVisits: 240, checkoutRate: 0.52, purchaseRate: 0.60 },
    // Planted story: high mobile traffic from Meta with severe Checkout -> Purchase drop-off (74% drop-off)
    { source: 'meta_ads', device: 'mobile', landingPage: '/winter-drop', baseVisits: 680, checkoutRate: 0.45, purchaseRate: 0.24 },
    { source: 'organic', device: 'desktop', landingPage: '/', baseVisits: 310, checkoutRate: 0.58, purchaseRate: 0.64 },
  ];

  for (const date of dates) {
    for (const c of cohorts) {
      const jitter = 0.85 + rand() * 0.3;
      const visits = Math.max(10, Math.round(c.baseVisits * jitter));
      const viewProduct = Math.round(visits * (0.62 + rand() * 0.08));
      const addToCart = Math.round(viewProduct * (0.28 + rand() * 0.06));
      const checkout = Math.round(addToCart * c.checkoutRate);
      const purchase = Math.round(checkout * c.purchaseRate);

      rows.push(
        { date, step: 'VISIT', source: c.source, device: c.device, landingPage: c.landingPage, count: visits },
        { date, step: 'VIEW_PRODUCT', source: c.source, device: c.device, landingPage: c.landingPage, count: viewProduct },
        { date, step: 'ADD_TO_CART', source: c.source, device: c.device, landingPage: c.landingPage, count: addToCart },
        { date, step: 'CHECKOUT', source: c.source, device: c.device, landingPage: c.landingPage, count: checkout },
        { date, step: 'PURCHASE', source: c.source, device: c.device, landingPage: c.landingPage, count: purchase },
      );
    }
  }

  return rows;
}

/**
 * Generates deterministic Search Console organic keyword rows with:
 * - High-rank (#1.2–#1.8) brand & core terms overlapping paid Google Ads keywords (CANNIBALIZATION_RISK)
 * - High-impression position #6–#11 non-brand terms with zero paid coverage (ORGANIC_GAP)
 */
export function generateDemoSeoKeywords(
  from: string,
  to: string,
  seedPaidKeywords: readonly string[] = [],
  seed = 20261202,
): SeoKeywordInputRow[] {
  const rand = mulberry32(seed);
  const dates = enumerateDatesUtc(from, to);
  const rows: SeoKeywordInputRow[] = [];

  const overlapQueries = seedPaidKeywords.slice(0, 4).map((kw, idx) => ({
    query: kw.toLowerCase(),
    page: `https://store.example.com/collections/${idx + 1}`,
    baseImpr: 1800 - idx * 220,
    ctr: 0.24 - idx * 0.03,
    pos: 1.2 + idx * 0.2,
  }));

  const gapQueries = [
    { query: 'breathable running sneakers bd', page: 'https://store.example.com/running-shoes', baseImpr: 2600, ctr: 0.032, pos: 7.4 },
    { query: 'waterproof winter jacket price', page: 'https://store.example.com/winter-jackets', baseImpr: 3100, ctr: 0.028, pos: 8.6 },
    { query: 'best leather wallet gift', page: 'https://store.example.com/accessories', baseImpr: 1450, ctr: 0.045, pos: 6.2 },
    { query: 'organic cotton hoodie online', page: 'https://store.example.com/hoodies', baseImpr: 920, ctr: 0.055, pos: 4.8 },
    { query: 'express delivery footwear dhaka', page: 'https://store.example.com/shipping', baseImpr: 420, ctr: 0.09, pos: 3.1 },
  ];

  const allQueries = [...overlapQueries, ...gapQueries];

  for (const date of dates) {
    for (const q of allQueries) {
      const jitter = 0.8 + rand() * 0.4;
      const impressions = Math.max(10, Math.round(q.baseImpr * jitter));
      const clicks = Math.min(impressions, Math.round(impressions * q.ctr * (0.9 + rand() * 0.2)));
      const position = Number(Math.max(1, q.pos + (rand() - 0.5) * 0.6).toFixed(2));
      rows.push({
        date,
        query: q.query,
        page: q.page,
        clicks,
        impressions,
        position,
      });
    }
  }

  return rows;
}
