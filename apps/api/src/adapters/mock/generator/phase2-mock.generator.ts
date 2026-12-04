import {
  FunnelStepInputRow,
  Ga4LandingPageInputRow,
  Ga4TrafficInputRow,
  SeoKeywordInputRow,
} from '@adpilot/shared';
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

/**
 * Generates deterministic GA4 traffic acquisition rows correlated with Google & Meta campaigns
 * plus organic/direct channels across desktop & mobile.
 */
export function generateDemoGa4Traffic(
  from: string,
  to: string,
  campaigns: ReadonlyArray<{ name: string; platform: string }> = [],
  seed = 20261203,
): Ga4TrafficInputRow[] {
  const rand = mulberry32(seed);
  const dates = enumerateDatesUtc(from, to);
  const rows: Ga4TrafficInputRow[] = [];
  const propertyId = '334455667';

  const googleCampaign =
    campaigns.find((c) => c.platform === 'GOOGLE')?.name ?? 'Brand - Search';
  const metaCampaign =
    campaigns.find((c) => c.platform === 'META')?.name ?? 'Prospecting - Video';

  const cohorts = [
    {
      source: 'google',
      medium: 'cpc',
      campaign: googleCampaign,
      channelGroup: 'Paid Search',
      device: 'desktop',
      baseSessions: 310,
      engRate: 0.72,
      bounceRate: 0.28,
      duration: 195,
      convRate: 0.048,
      aovUsd: 68,
    },
    {
      source: 'google',
      medium: 'cpc',
      campaign: googleCampaign,
      channelGroup: 'Paid Search',
      device: 'mobile',
      baseSessions: 420,
      engRate: 0.64,
      bounceRate: 0.36,
      duration: 148,
      convRate: 0.034,
      aovUsd: 58,
    },
    {
      source: 'meta',
      medium: 'paid_social',
      campaign: metaCampaign,
      channelGroup: 'Paid Social',
      device: 'mobile',
      baseSessions: 560,
      engRate: 0.54,
      bounceRate: 0.46,
      duration: 112,
      convRate: 0.022,
      aovUsd: 52,
    },
    {
      source: 'meta',
      medium: 'paid_social',
      campaign: metaCampaign,
      channelGroup: 'Paid Social',
      device: 'desktop',
      baseSessions: 170,
      engRate: 0.61,
      bounceRate: 0.39,
      duration: 142,
      convRate: 0.029,
      aovUsd: 62,
    },
    {
      source: 'google',
      medium: 'organic',
      campaign: '(organic)',
      channelGroup: 'Organic Search',
      device: 'desktop',
      baseSessions: 290,
      engRate: 0.69,
      bounceRate: 0.31,
      duration: 184,
      convRate: 0.038,
      aovUsd: 64,
    },
    {
      source: '(direct)',
      medium: '(none)',
      campaign: '(direct)',
      channelGroup: 'Direct',
      device: 'desktop',
      baseSessions: 165,
      engRate: 0.66,
      bounceRate: 0.34,
      duration: 160,
      convRate: 0.041,
      aovUsd: 72,
    },
  ];

  for (const date of dates) {
    for (const c of cohorts) {
      const jitter = 0.85 + rand() * 0.3;
      const sessions = Math.max(10, Math.round(c.baseSessions * jitter));
      const totalUsers = Math.max(sessions - Math.round(sessions * (0.08 + rand() * 0.08)), 1);
      const newUsers = Math.round(totalUsers * (0.55 + rand() * 0.15));
      const engagedSessions = Math.min(sessions, Math.round(sessions * c.engRate));
      const bounceRate = Number(Math.min(0.95, Math.max(0.05, c.bounceRate + (rand() - 0.5) * 0.05)).toFixed(4));
      const avgSessionDurationSec = Number((c.duration * (0.9 + rand() * 0.2)).toFixed(2));
      const eventCount = Math.round(sessions * (4.2 + rand() * 2.1));
      const conversions = Number((sessions * c.convRate * (0.85 + rand() * 0.3)).toFixed(4));
      const revenueMicros = BigInt(Math.round(conversions * c.aovUsd * 1_000_000));

      rows.push({
        propertyId,
        date,
        sessionSource: c.source,
        sessionMedium: c.medium,
        sessionCampaignName: c.campaign,
        defaultChannelGroup: c.channelGroup,
        deviceCategory: c.device,
        sessions,
        totalUsers,
        newUsers,
        engagedSessions,
        bounceRate,
        avgSessionDurationSec,
        eventCount,
        conversions,
        purchaseRevenueMicros: revenueMicros.toString(),
        currency: 'USD',
      });
    }
  }

  return rows;
}

/**
 * Generates deterministic GA4 landing page rows matching globalbrand.com.bd storefront routes.
 */
export function generateDemoGa4LandingPages(
  from: string,
  to: string,
  seed = 20261204,
): Ga4LandingPageInputRow[] {
  const rand = mulberry32(seed);
  const dates = enumerateDatesUtc(from, to);
  const rows: Ga4LandingPageInputRow[] = [];
  const propertyId = '334455667';

  const pages = [
    {
      landingPage: '/',
      sourceMedium: 'google / organic',
      device: 'desktop',
      baseSessions: 260,
      engRate: 0.68,
      bounceRate: 0.32,
      duration: 165,
      convRate: 0.032,
      aovUsd: 62,
    },
    {
      landingPage: '/laptops/asus-vivobook-15',
      sourceMedium: 'google / cpc',
      device: 'desktop',
      baseSessions: 210,
      engRate: 0.74,
      bounceRate: 0.26,
      duration: 215,
      convRate: 0.045,
      aovUsd: 95,
    },
    {
      landingPage: '/networking/tp-link-archer-ax55',
      sourceMedium: 'google / cpc',
      device: 'mobile',
      baseSessions: 240,
      engRate: 0.67,
      bounceRate: 0.33,
      duration: 154,
      convRate: 0.039,
      aovUsd: 54,
    },
    {
      landingPage: '/monitors/lg-ultragear-27',
      sourceMedium: 'meta / paid_social',
      device: 'mobile',
      baseSessions: 390,
      engRate: 0.52,
      bounceRate: 0.48,
      duration: 108,
      convRate: 0.019,
      aovUsd: 78,
    },
    {
      landingPage: '/components/msi-motherboards',
      sourceMedium: '(direct) / (none)',
      device: 'desktop',
      baseSessions: 145,
      engRate: 0.71,
      bounceRate: 0.29,
      duration: 192,
      convRate: 0.042,
      aovUsd: 88,
    },
  ];

  for (const date of dates) {
    for (const p of pages) {
      const jitter = 0.85 + rand() * 0.3;
      const sessions = Math.max(8, Math.round(p.baseSessions * jitter));
      const totalUsers = Math.max(sessions - Math.round(sessions * 0.1), 1);
      const engagedSessions = Math.min(sessions, Math.round(sessions * p.engRate));
      const bounceRate = Number(Math.min(0.95, Math.max(0.05, p.bounceRate + (rand() - 0.5) * 0.04)).toFixed(4));
      const avgSessionDurationSec = Number((p.duration * (0.9 + rand() * 0.2)).toFixed(2));
      const conversions = Number((sessions * p.convRate * (0.85 + rand() * 0.3)).toFixed(4));
      const revenueMicros = BigInt(Math.round(conversions * p.aovUsd * 1_000_000));

      rows.push({
        propertyId,
        date,
        landingPage: p.landingPage,
        sessionSourceMedium: p.sourceMedium,
        deviceCategory: p.device,
        sessions,
        totalUsers,
        engagedSessions,
        bounceRate,
        avgSessionDurationSec,
        conversions,
        purchaseRevenueMicros: revenueMicros.toString(),
        currency: 'USD',
      });
    }
  }

  return rows;
}
