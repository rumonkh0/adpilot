import { BreakdownType } from '@adpilot/shared';
import {
  AccountStructure,
  AuctionInsightRow,
  BreakdownRow,
  MetricRow,
  SearchTermRow,
} from '../../../domain';
import { diffDaysUtc, getDayOfWeekCode } from './date-utils';
import { MOCK_ACCOUNTS, PLANTED_STORIES } from './planted-stories';
import { SeededRng } from './prng';
import { CampaignProfile } from './structure.generator';

export interface GeneratedMetrics {
  readonly googleMetrics: MetricRow[];
  readonly metaMetrics: MetricRow[];
  readonly googleBreakdowns: BreakdownRow[];
  readonly metaBreakdowns: BreakdownRow[];
  readonly googleSearchTerms: SearchTermRow[];
  readonly googleAuctionInsights: AuctionInsightRow[];
}

const DEVICES: ReadonlyArray<{ value: string; share: number }> = [
  { value: 'mobile', share: 0.64 },
  { value: 'desktop', share: 0.3 },
  { value: 'tablet', share: 0.06 },
];

const GOOGLE_PLACEMENTS: ReadonlyArray<{ value: string; share: number }> = [
  { value: 'google_search', share: 0.72 },
  { value: 'search_partners', share: 0.16 },
  { value: 'display_network', share: 0.12 },
];

const META_PLACEMENTS: ReadonlyArray<{ value: string; share: number }> = [
  { value: 'facebook_feed', share: 0.36 },
  { value: 'instagram_reels', share: 0.34 },
  { value: 'instagram_stories', share: 0.2 },
  { value: 'audience_network', share: 0.1 },
];

const AGE_GENDERS: ReadonlyArray<{ value: string; share: number }> = [
  { value: '18-24|female', share: 0.14 },
  { value: '18-24|male', share: 0.12 },
  { value: '25-34|female', share: 0.24 },
  { value: '25-34|male', share: 0.2 },
  { value: '35-44|female', share: 0.16 },
  { value: '35-44|male', share: 0.14 },
];

const COUNTRIES: ReadonlyArray<{ value: string; share: number }> = [
  { value: 'BD', share: 0.42 },
  { value: 'US', share: 0.24 },
  { value: 'GB', share: 0.14 },
  { value: 'CA', share: 0.11 },
  { value: 'AE', share: 0.09 },
];

const REGIONS: ReadonlyArray<{ value: string; share: number }> = [
  { value: 'BD-C', share: 0.34 },
  { value: 'BD-B', share: 0.18 },
  { value: 'US-CA', share: 0.2 },
  { value: 'US-NY', share: 0.15 },
  { value: 'GB-LND', share: 0.13 },
];

const HOURS: ReadonlyArray<{ value: string; share: number }> = [
  { value: '02', share: 0.05 },
  { value: '06', share: 0.08 },
  { value: '10', share: 0.16 },
  { value: '14', share: 0.22 },
  { value: '18', share: 0.26 },
  { value: '22', share: 0.23 },
];

const GOOGLE_NETWORKS: ReadonlyArray<{ value: string; share: number }> = [
  { value: 'SEARCH', share: 0.78 },
  { value: 'CONTENT', share: 0.22 },
];

const COMPETITORS = [
  { domain: 'competitor-alpha.com', isBase: 0.56, overlap: 0.49, outrank: 0.42 },
  { domain: 'competitor-beta.com', isBase: 0.41, overlap: 0.37, outrank: 0.58 },
  { domain: 'competitor-gamma.com', isBase: 0.29, overlap: 0.25, outrank: 0.67 },
] as const;

const CONVERTING_SEARCH_TERMS = [
  'buy winter jacket online',
  'official brand coat',
  'premium men winter jacket',
  'women trench coat sale',
  'express delivery clothing store',
  'best winter fashion shop',
  'global brand official site',
  'warm puffer jacket price',
  'shop winter collection 2026',
  'insulated parka jacket buy',
  'brand store dhaka delivery',
  'waterproof jacket online order',
  'cashmere sweater discount',
  'winter boots authentic shop',
  'mens hoodie premium cotton',
  'womens wool cardigan buy',
  'stylish fleece jacket online',
  'kids winter jacket shop',
  'thermal wear online store',
  'winter accessories scarf gloves',
  'formal winter coat men',
  'designer jacket winter sale',
  'organic cotton sweatshirt',
  'heavyweight winter parka',
  'lightweight down jacket buy',
] as const;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatDec(val: number, digits: number): string {
  return val.toFixed(digits);
}

function seasonalMultiplier(date: string, dayIdx: number, totalDays: number, platform: 'GOOGLE' | 'META'): number {
  const dow = getDayOfWeekCode(date);
  let dowFactor = 1.0;
  if (platform === 'GOOGLE') {
    dowFactor = dow === 'sun' || dow === 'sat' ? 0.9 : dow === 'tue' || dow === 'wed' || dow === 'thu' ? 1.07 : 1.0;
  } else {
    dowFactor = dow === 'fri' || dow === 'sat' || dow === 'sun' ? 1.1 : 0.96;
  }

  // Gradual 12-month growth
  const growth = 0.88 + 0.26 * (dayIdx / Math.max(1, totalDays - 1));

  // Event spikes: Eid Sale & Late November Winter Sale
  const eidDist = Math.abs(diffDaysUtc(PLANTED_STORIES.EID_SALE_DATE, date));
  const eidSpike = eidDist <= 3 ? 1.45 - eidDist * 0.08 : 1.0;

  const novDist = Math.abs(diffDaysUtc('2026-11-27', date));
  const novSpike = novDist <= 2 ? 1.32 - novDist * 0.06 : 1.0;

  return dowFactor * growth * eidSpike * novSpike;
}

function splitBreakdowns(
  accountExternalId: string,
  platform: 'GOOGLE' | 'META',
  campaignExternalId: string,
  date: string,
  breakdownType: BreakdownType,
  buckets: ReadonlyArray<{ value: string; share: number }>,
  totalImpressions: number,
  totalClicks: number,
  totalCostMicros: bigint,
  totalConversions: number,
  totalValueMicros: bigint,
  rng: SeededRng,
): BreakdownRow[] {
  const rows: BreakdownRow[] = [];
  let remImp = totalImpressions;
  let remClicks = totalClicks;
  let remCost = totalCostMicros;
  let remConv = totalConversions;
  let remVal = totalValueMicros;

  for (let i = 0; i < buckets.length; i += 1) {
    const b = buckets[i]!;
    const isLast = i === buckets.length - 1;
    const jitter = isLast ? 1 : clamp(b.share * rng.float(0.88, 1.12), 0.02, 0.95);

    const imp = isLast ? Math.max(0, remImp) : Math.min(remImp, Math.round(totalImpressions * jitter));
    const rawClicks = isLast ? Math.max(0, remClicks) : Math.min(remClicks, Math.round(totalClicks * jitter));
    const clicks = Math.min(imp, rawClicks);
    const cost = isLast
      ? remCost > 0n
        ? remCost
        : 0n
      : BigInt(Math.max(0, Math.min(Number(remCost), Math.round(Number(totalCostMicros) * jitter))));
    const conv = isLast ? Math.max(0, remConv) : Math.min(remConv, totalConversions * jitter);
    const val = isLast
      ? remVal > 0n
        ? remVal
        : 0n
      : BigInt(
          Math.max(0, Math.min(Number(remVal), Math.round(Number(totalValueMicros) * jitter))),
        );

    remImp -= imp;
    remClicks -= clicks;
    remCost -= cost;
    remConv -= conv;
    remVal -= val;

    rows.push({
      accountExternalId,
      platform,
      entityType: 'CAMPAIGN',
      entityExternalId: campaignExternalId,
      campaignExternalId,
      date,
      breakdownType,
      breakdownValue: b.value,
      impressions: imp,
      clicks,
      costMicros: cost,
      conversions: formatDec(Math.max(0, conv), 4),
      conversionValueMicros: val,
    });
  }

  return rows;
}

export function generateMetrics(
  dates: readonly string[],
  google: AccountStructure,
  meta: AccountStructure,
  profiles: Map<string, CampaignProfile>,
  rng: SeededRng,
): GeneratedMetrics {
  const googleMetrics: MetricRow[] = [];
  const metaMetrics: MetricRow[] = [];
  const googleBreakdowns: BreakdownRow[] = [];
  const metaBreakdowns: BreakdownRow[] = [];
  const googleSearchTerms: SearchTermRow[] = [];
  const googleAuctionInsights: AuctionInsightRow[] = [];

  const totalDays = dates.length;
  const breakdownStartIdx = Math.max(0, totalDays - 60);
  const fatigueStartIdx = Math.max(0, totalDays - PLANTED_STORIES.FATIGUE_WINDOW_DAYS);

  const generateForPlatform = (structure: AccountStructure, targetMetrics: MetricRow[], targetBreakdowns: BreakdownRow[]): void => {
    const platform = structure.account.platform;
    const accountId = structure.account.externalId;

    const adGroupsByCampaign = new Map<string, typeof structure.adGroups>();
    for (const ag of structure.adGroups) {
      const list = adGroupsByCampaign.get(ag.campaignExternalId) ?? [];
      list.push(ag);
      adGroupsByCampaign.set(ag.campaignExternalId, list);
    }

    const adsByAdGroup = new Map<string, typeof structure.ads>();
    for (const ad of structure.ads) {
      const list = adsByAdGroup.get(ad.adGroupExternalId) ?? [];
      list.push(ad);
      adsByAdGroup.set(ad.adGroupExternalId, list);
    }

    const keywordsByAdGroup = new Map<string, typeof structure.keywords>();
    for (const kw of structure.keywords) {
      const list = keywordsByAdGroup.get(kw.adGroupExternalId) ?? [];
      list.push(kw);
      keywordsByAdGroup.set(kw.adGroupExternalId, list);
    }

    const creativeById = new Map(structure.creatives.map((c) => [c.externalId, c]));

    for (let dayIdx = 0; dayIdx < totalDays; dayIdx += 1) {
      const date = dates[dayIdx]!;
      const isTrackingBroken = date === PLANTED_STORIES.TRACKING_BROKEN_DATE;
      const dow = getDayOfWeekCode(date);

      for (const campaign of structure.campaigns) {
        const profile = profiles.get(campaign.externalId);
        if (!profile) continue;

        const season = seasonalMultiplier(date, dayIdx, totalDays, platform);
        // Budget variation creates realistic scatter along diminishing-returns curve
        const spendVariation = rng.float(0.68, 1.38);
        const targetCampaignSpendUsd = profile.baseDailySpendUsd * season * spendVariation;

        // Diminishing returns: revenue = alpha * spend^beta
        // At baseDailySpendUsd, revenue = baseDailySpendUsd * baseRoas
        // => alpha = baseRoas * baseDailySpendUsd^(1 - beta)
        const alpha =
          profile.baseRoas * Math.pow(profile.baseDailySpendUsd, 1 - profile.diminishingExponent);
        const expectedCampaignRevenueUsd =
          alpha * Math.pow(Math.max(1, targetCampaignSpendUsd), profile.diminishingExponent) *
          rng.float(0.94, 1.06);

        const adGroups = adGroupsByCampaign.get(campaign.externalId) ?? [];
        let cmpImp = 0;
        let cmpClicks = 0;
        let cmpCostMicros = 0n;
        let cmpConversions = 0;
        let cmpValueMicros = 0n;
        let cmpReach = 0;
        let cmpVideo3s = 0;
        let cmpThruPlays = 0;
        let cmpP25 = 0;
        let cmpP50 = 0;
        let cmpP75 = 0;
        let cmpP100 = 0;

        for (let gi = 0; gi < adGroups.length; gi += 1) {
          const ag = adGroups[gi]!;
          const agShare = gi === 0 ? 0.56 : 0.44;
          const ads = adsByAdGroup.get(ag.externalId) ?? [];

          let agImp = 0;
          let agClicks = 0;
          let agCostMicros = 0n;
          let agConversions = 0;
          let agValueMicros = 0n;
          let agReach = 0;
          let agVideo3s = 0;
          let agThruPlays = 0;
          let agP25 = 0;
          let agP50 = 0;
          let agP75 = 0;
          let agP100 = 0;

          for (const ad of ads) {
            const adShare = 1 / Math.max(1, ads.length);
            const adSpendUsd = targetCampaignSpendUsd * agShare * adShare;
            let ctr = profile.baseCtr * rng.float(0.9, 1.1);
            let frequencyVal: number | null = null;

            // Planted Story #1: Meta Creative Fatigue over trailing 14 days
            const isFatiguedAd =
              ad.externalId === PLANTED_STORIES.FATIGUED_AD_EXTERNAL_ID &&
              dayIdx >= fatigueStartIdx;

            if (isFatiguedAd) {
              const progress =
                (dayIdx - fatigueStartIdx) /
                Math.max(1, PLANTED_STORIES.FATIGUE_WINDOW_DAYS - 1);
              frequencyVal = 1.85 + 3.05 * progress + rng.float(-0.04, 0.04);
              ctr = 0.0235 - 0.0135 * progress + rng.float(-0.0004, 0.0004);
            } else if (platform === 'META') {
              frequencyVal = rng.float(1.25, 2.05);
            }

            const cpcUsd = profile.baseCpcUsd * rng.float(0.92, 1.08);
            const rawClicks = Math.max(1, Math.round(adSpendUsd / Math.max(0.05, cpcUsd)));
            const impressions = Math.max(rawClicks, Math.round(rawClicks / clamp(ctr, 0.003, 0.25)));
            const clicks = Math.min(impressions, rawClicks);
            const costMicros = BigInt(Math.max(100_000, Math.round(adSpendUsd * 1_000_000)));

            // Planted Story #4: Tracking Broken Day -> 0 conversions while clicks stay normal
            let revenueUsd = expectedCampaignRevenueUsd * agShare * adShare;
            if (isFatiguedAd) {
              // Fatigued ad also loses conversion efficiency
              const progress =
                (dayIdx - fatigueStartIdx) /
                Math.max(1, PLANTED_STORIES.FATIGUE_WINDOW_DAYS - 1);
              revenueUsd *= 1 - 0.45 * progress;
            }

            const aovUsd = 38;
            const conversions = isTrackingBroken ? 0 : Math.max(0, revenueUsd / aovUsd);
            const conversionValueMicros = isTrackingBroken
              ? 0n
              : BigInt(Math.max(0, Math.round(revenueUsd * 1_000_000)));

            let reach: number | null = null;
            let videoViews3s: number | null = null;
            let thruPlays: number | null = null;
            let videoP25: number | null = null;
            let videoP50: number | null = null;
            let videoP75: number | null = null;
            let videoP100: number | null = null;

            if (platform === 'META' && frequencyVal !== null) {
              reach = Math.max(1, Math.round(impressions / frequencyVal));
              const creative = ad.creativeExternalId
                ? creativeById.get(ad.creativeExternalId)
                : undefined;
              if (creative?.type === 'VIDEO') {
                videoViews3s = Math.round(impressions * rng.float(0.36, 0.44));
                thruPlays = Math.round(videoViews3s * rng.float(0.32, 0.42));
                videoP25 = Math.round(videoViews3s * 0.72);
                videoP50 = Math.round(videoViews3s * 0.48);
                videoP75 = Math.round(videoViews3s * 0.3);
                videoP100 = Math.round(videoViews3s * 0.18);
              }
            } else if (platform === 'GOOGLE') {
              const creative = ad.creativeExternalId
                ? creativeById.get(ad.creativeExternalId)
                : undefined;
              if (creative?.type === 'YOUTUBE_VIDEO') {
                // Deterministic ratios preserve shared SeededRng sequence for Meta & orders
                videoP25 = Math.round(impressions * 0.44);
                videoP50 = Math.round(impressions * 0.31);
                videoP75 = Math.round(impressions * 0.21);
                videoP100 = Math.round(impressions * 0.13);
                thruPlays = Math.round(impressions * 0.28);
                videoViews3s = Math.max(thruPlays, videoP25);
              }
            }

            targetMetrics.push({
              accountExternalId: accountId,
              platform,
              entityType: 'AD',
              entityExternalId: ad.externalId,
              campaignExternalId: campaign.externalId,
              date,
              currency: MOCK_ACCOUNTS.CURRENCY,
              impressions,
              clicks,
              costMicros,
              conversions: formatDec(conversions, 4),
              conversionValueMicros,
              reach,
              frequency: frequencyVal !== null ? formatDec(frequencyVal, 4) : null,
              videoViews3s,
              thruPlays,
              videoP25,
              videoP50,
              videoP75,
              videoP100,
              impressionShare: null,
              lostIsBudget: null,
              lostIsRank: null,
            });

            agImp += impressions;
            agClicks += clicks;
            agCostMicros += costMicros;
            agConversions += conversions;
            agValueMicros += conversionValueMicros;
            agReach += reach ?? 0;
            agVideo3s += videoViews3s ?? 0;
            agThruPlays += thruPlays ?? 0;
            agP25 += videoP25 ?? 0;
            agP50 += videoP50 ?? 0;
            agP75 += videoP75 ?? 0;
            agP100 += videoP100 ?? 0;
          }

          // AD_GROUP daily rollup
          const agFreq = platform === 'META' && agReach > 0 ? agImp / agReach : null;
          targetMetrics.push({
            accountExternalId: accountId,
            platform,
            entityType: 'AD_GROUP',
            entityExternalId: ag.externalId,
            campaignExternalId: campaign.externalId,
            date,
            currency: MOCK_ACCOUNTS.CURRENCY,
            impressions: agImp,
            clicks: agClicks,
            costMicros: agCostMicros,
            conversions: formatDec(agConversions, 4),
            conversionValueMicros: agValueMicros,
            reach: platform === 'META' ? agReach : null,
            frequency: agFreq !== null ? formatDec(agFreq, 4) : null,
            videoViews3s: agVideo3s > 0 ? agVideo3s : null,
            thruPlays: agThruPlays > 0 ? agThruPlays : null,
            videoP25: agP25 > 0 ? agP25 : null,
            videoP50: agP50 > 0 ? agP50 : null,
            videoP75: agP75 > 0 ? agP75 : null,
            videoP100: agP100 > 0 ? agP100 : null,
            impressionShare: null,
            lostIsBudget: null,
            lostIsRank: null,
          });

          // KEYWORD daily rows for Google Search (recent 60 days to keep volume crisp)
          if (platform === 'GOOGLE' && dayIdx >= breakdownStartIdx) {
            const keywords = keywordsByAdGroup.get(ag.externalId) ?? [];
            for (let ki = 0; ki < keywords.length; ki += 1) {
              const kw = keywords[ki]!;
              const share = 1 / Math.max(1, keywords.length);
              const kImp = Math.max(1, Math.round(agImp * share));
              const kClicks = Math.min(kImp, Math.round(agClicks * share));
              const kCost = BigInt(Math.round(Number(agCostMicros) * share));
              const kConv = agConversions * share;
              const kVal = BigInt(Math.round(Number(agValueMicros) * share));
              targetMetrics.push({
                accountExternalId: accountId,
                platform: 'GOOGLE',
                entityType: 'KEYWORD',
                entityExternalId: kw.externalId,
                campaignExternalId: campaign.externalId,
                date,
                currency: MOCK_ACCOUNTS.CURRENCY,
                impressions: kImp,
                clicks: kClicks,
                costMicros: kCost,
                conversions: formatDec(kConv, 4),
                conversionValueMicros: kVal,
              });
            }
          }

          cmpImp += agImp;
          cmpClicks += agClicks;
          cmpCostMicros += agCostMicros;
          cmpConversions += agConversions;
          cmpValueMicros += agValueMicros;
          cmpReach += agReach;
          cmpVideo3s += agVideo3s;
          cmpThruPlays += agThruPlays;
          cmpP25 += agP25;
          cmpP50 += agP50;
          cmpP75 += agP75;
          cmpP100 += agP100;
        }

        // Google Impression Share + Planted Story #2 (Brand - Search losing IS due to budget)
        let impressionShare: string | null = null;
        let lostIsBudget: string | null = null;
        let lostIsRank: string | null = null;

        if (platform === 'GOOGLE') {
          if (campaign.externalId === PLANTED_STORIES.BUDGET_LIMITED_CAMPAIGN_EXTERNAL_ID) {
            const lostB = rng.float(0.3, 0.38);
            const lostR = rng.float(0.05, 0.09);
            const isVal = clamp(1 - lostB - lostR, 0.4, 0.7);
            impressionShare = formatDec(isVal, 4);
            lostIsBudget = formatDec(lostB, 4);
            lostIsRank = formatDec(lostR, 4);
          } else {
            const lostB = rng.float(0.04, 0.14);
            const lostR = rng.float(0.14, 0.28);
            const isVal = clamp(1 - lostB - lostR, 0.35, 0.85);
            impressionShare = formatDec(isVal, 4);
            lostIsBudget = formatDec(lostB, 4);
            lostIsRank = formatDec(lostR, 4);
          }
        }

        const cmpFreq = platform === 'META' && cmpReach > 0 ? cmpImp / cmpReach : null;

        targetMetrics.push({
          accountExternalId: accountId,
          platform,
          entityType: 'CAMPAIGN',
          entityExternalId: campaign.externalId,
          campaignExternalId: campaign.externalId,
          date,
          currency: MOCK_ACCOUNTS.CURRENCY,
          impressions: cmpImp,
          clicks: cmpClicks,
          costMicros: cmpCostMicros,
          conversions: formatDec(cmpConversions, 4),
          conversionValueMicros: cmpValueMicros,
          reach: platform === 'META' ? cmpReach : null,
          frequency: cmpFreq !== null ? formatDec(cmpFreq, 4) : null,
          videoViews3s: cmpVideo3s > 0 ? cmpVideo3s : null,
          thruPlays: cmpThruPlays > 0 ? cmpThruPlays : null,
          videoP25: cmpP25 > 0 ? cmpP25 : null,
          videoP50: cmpP50 > 0 ? cmpP50 : null,
          videoP75: cmpP75 > 0 ? cmpP75 : null,
          videoP100: cmpP100 > 0 ? cmpP100 : null,
          impressionShare,
          lostIsBudget,
          lostIsRank,
        });

        // Breakdowns for trailing 60 days across all 9 BreakdownTypes
        if (dayIdx >= breakdownStartIdx) {
          targetBreakdowns.push(
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'DEVICE', DEVICES, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'PLACEMENT', platform === 'GOOGLE' ? GOOGLE_PLACEMENTS : META_PLACEMENTS, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'AGE_GENDER', AGE_GENDERS, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'COUNTRY', COUNTRIES, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'REGION', REGIONS, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'HOUR_OF_DAY', HOURS, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'DAY_OF_WEEK', [{ value: dow, share: 1 }], cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            ...splitBreakdowns(
              accountId,
              platform,
              campaign.externalId,
              date,
              'HOUR_X_DAY',
              HOURS.map((h) => ({ value: `${dow}|${h.value}`, share: h.share })),
              cmpImp,
              cmpClicks,
              cmpCostMicros,
              cmpConversions,
              cmpValueMicros,
              rng,
            ),
          );

          if (platform === 'GOOGLE') {
            targetBreakdowns.push(
              ...splitBreakdowns(accountId, platform, campaign.externalId, date, 'NETWORK', GOOGLE_NETWORKS, cmpImp, cmpClicks, cmpCostMicros, cmpConversions, cmpValueMicros, rng),
            );

            // Auction Insights for Google Search campaigns
            if (campaign.channelType === 'SEARCH') {
              for (const comp of COMPETITORS) {
                googleAuctionInsights.push({
                  campaignExternalId: campaign.externalId,
                  date,
                  competitorDomain: comp.domain,
                  impressionShare: formatDec(clamp(comp.isBase + rng.float(-0.04, 0.04), 0.05, 0.95), 4),
                  overlapRate: formatDec(clamp(comp.overlap + rng.float(-0.04, 0.04), 0.05, 0.95), 4),
                  outrankingShare: formatDec(clamp(comp.outrank + rng.float(-0.04, 0.04), 0.05, 0.95), 4),
                });
              }
            }
          }
        }
      }
    }
  };

  generateForPlatform(google, googleMetrics, googleBreakdowns);
  generateForPlatform(meta, metaMetrics, metaBreakdowns);

  // ─── GOOGLE SEARCH TERMS (~2,000 rows including Planted Story #3 waste terms) ───
  const searchTermDates = dates.slice(-40);
  for (const date of searchTermDates) {
    const isTrackingBroken = date === PLANTED_STORIES.TRACKING_BROKEN_DATE;

    // 25 planted waste terms -> 25 * 40 = 1,000 rows of zero-conversion waste spend
    for (const wasteTerm of PLANTED_STORIES.WASTE_SEARCH_TERMS) {
      const impressions = rng.int(45, 220);
      const clicks = Math.min(impressions, rng.int(2, 12));
      const costMicros = BigInt(clicks) * BigInt(rng.int(450_000, 950_000));
      googleSearchTerms.push({
        campaignExternalId: PLANTED_STORIES.WASTE_SEARCH_CAMPAIGN_EXTERNAL_ID,
        adGroupExternalId: PLANTED_STORIES.WASTE_SEARCH_ADGROUP_EXTERNAL_ID,
        date,
        term: wasteTerm,
        matchType: 'BROAD',
        impressions,
        clicks,
        costMicros,
        conversions: '0.0000',
        conversionValueMicros: 0n,
      });
    }

    // 25 converting terms -> 25 * 40 = 1,000 rows (total = 2,000 search term rows)
    for (let ti = 0; ti < CONVERTING_SEARCH_TERMS.length; ti += 1) {
      const term = CONVERTING_SEARCH_TERMS[ti]!;
      const campaignExtId = ti < 10 ? 'google-cmp-01' : 'google-cmp-02';
      const adGroupExtId = ti < 10 ? 'google-adg-01-1' : 'google-adg-02-2';
      const impressions = rng.int(80, 480);
      const clicks = Math.min(impressions, rng.int(5, 35));
      const costMicros = BigInt(clicks) * BigInt(rng.int(350_000, 750_000));
      const conv = isTrackingBroken ? 0 : rng.float(0.5, 4.2);
      const valMicros = isTrackingBroken ? 0n : BigInt(Math.round(conv * 42 * 1_000_000));

      googleSearchTerms.push({
        campaignExternalId: campaignExtId,
        adGroupExternalId: adGroupExtId,
        date,
        term,
        matchType: ti % 2 === 0 ? 'EXACT' : 'PHRASE',
        impressions,
        clicks,
        costMicros,
        conversions: formatDec(conv, 4),
        conversionValueMicros: valMicros,
      });
    }
  }

  return {
    googleMetrics,
    metaMetrics,
    googleBreakdowns,
    metaBreakdowns,
    googleSearchTerms,
    googleAuctionInsights,
  };
}
