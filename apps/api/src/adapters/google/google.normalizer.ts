import {
  BreakdownType,
  decimalStringToMicros,
  EntityStatus,
  EntityType,
  parseMicros,
} from '@adpilot/shared';
import {
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  AuctionInsightRow,
  BreakdownRow,
  CampaignDomain,
  CreativeAssetDomain,
  CreativeDomain,
  KeywordDomain,
  MetricRow,
  NegativeKeywordDomain,
  SearchTermRow,
} from '../../domain';
import { GoogleGaqlRow } from './google.types';

export function mapGoogleStatus(status?: string): EntityStatus {
  switch (status?.toUpperCase()) {
    case 'ENABLED':
    case 'ACTIVE':
      return 'ACTIVE';
    case 'PAUSED':
      return 'PAUSED';
    case 'REMOVED':
      return 'REMOVED';
    case 'DISAPPROVED':
      return 'DISAPPROVED';
    case 'UNDER_REVIEW':
    case 'PENDING_REVIEW':
      return 'PENDING_REVIEW';
    default:
      return 'PAUSED';
  }
}

export function mapEntityStatusToGoogle(status: EntityStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'ENABLED';
    case 'PAUSED':
      return 'PAUSED';
    case 'REMOVED':
    case 'ARCHIVED':
      return 'REMOVED';
    default:
      return 'PAUSED';
  }
}

function mapMatchType(matchType?: string): 'EXACT' | 'PHRASE' | 'BROAD' {
  switch (matchType?.toUpperCase()) {
    case 'EXACT':
      return 'EXACT';
    case 'PHRASE':
      return 'PHRASE';
    default:
      return 'BROAD';
  }
}

function mapQualityRating(
  val?: string,
): 'BELOW_AVERAGE' | 'AVERAGE' | 'ABOVE_AVERAGE' | null {
  if (val === 'BELOW_AVERAGE' || val === 'AVERAGE' || val === 'ABOVE_AVERAGE') {
    return val;
  }
  return null;
}

function clampShare(val?: number): string | null {
  if (val === undefined || val === null || !Number.isFinite(val)) return null;
  return Math.max(0, Math.min(1, val)).toFixed(4);
}

function clampRate(val?: number): number {
  if (val === undefined || val === null || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function normalizeGoogleAccount(
  row: GoogleGaqlRow,
  managerId?: string | null,
): AdAccountDomain | null {
  const c = row.customer;
  if (!c?.id) return null;
  return {
    platform: 'GOOGLE',
    externalId: c.id,
    name: c.descriptiveName ?? `Google Account ${c.id}`,
    currency: (c.currencyCode ?? 'USD').toUpperCase(),
    timezone: c.timeZone ?? 'UTC',
    status: mapGoogleStatus(c.status ?? 'ENABLED'),
    managerId: managerId ?? null,
  };
}

export function normalizeGoogleCampaign(
  row: GoogleGaqlRow,
  accountExternalId: string,
): CampaignDomain | null {
  const cmp = row.campaign;
  if (!cmp?.id) return null;
  return {
    accountExternalId,
    platform: 'GOOGLE',
    externalId: cmp.id,
    name: cmp.name ?? `Campaign ${cmp.id}`,
    objective: cmp.advertisingChannelType ?? null,
    channelType: cmp.advertisingChannelType ?? null,
    status: mapGoogleStatus(cmp.status),
    dailyBudgetMicros: row.campaignBudget?.amountMicros
      ? parseMicros(row.campaignBudget.amountMicros)
      : null,
    biddingStrategy: cmp.biddingStrategyType ?? null,
    startDate: (cmp.startDateTime ?? cmp.startDate)?.slice(0, 10) ?? null,
    endDate: (cmp.endDateTime ?? cmp.endDate)?.slice(0, 10) ?? null,
    raw: cmp as unknown as Record<string, unknown>,
  };
}

export function normalizeGoogleAdGroup(row: GoogleGaqlRow): AdGroupDomain | null {
  const ag = row.adGroup;
  const cmpId = row.campaign?.id;
  if (!ag?.id || !cmpId) return null;
  return {
    campaignExternalId: cmpId,
    platform: 'GOOGLE',
    externalId: ag.id,
    name: ag.name ?? `Ad Group ${ag.id}`,
    status: mapGoogleStatus(ag.status),
    targeting: null,
    dailyBudgetMicros: null,
    bidAmountMicros: ag.cpcBidMicros ? parseMicros(ag.cpcBidMicros) : null,
    learningStatus: null,
  };
}

export function normalizeGoogleAdAndCreative(
  row: GoogleGaqlRow,
  accountExternalId: string,
): { ad: AdDomain; creative: CreativeDomain } | null {
  const agId = row.adGroup?.id;
  const adObj = row.adGroupAd?.ad;
  if (!agId || !adObj?.id) return null;

  const compositeAdId = `${agId}~${adObj.id}`;
  const creativeExternalId = `google-cr-${compositeAdId}`;
  const rsa = adObj.responsiveSearchAd;
  const rda = adObj.responsiveDisplayAd;
  const vra = adObj.videoResponsiveAd;
  const assets: CreativeAssetDomain[] = [];

  if (rsa?.headlines) {
    for (const h of rsa.headlines) {
      if (!h.text) continue;
      const label =
        h.assetPerformanceLabel === 'BEST' || h.assetPerformanceLabel === 'LOW'
          ? h.assetPerformanceLabel
          : 'GOOD';
      assets.push({
        text: h.text,
        pinned: h.pinnedField ? 1 : null,
        performanceLabel: label,
      });
    }
  } else if (rda?.headlines) {
    for (const h of rda.headlines) {
      if (!h.text) continue;
      assets.push({ text: h.text, pinned: null, performanceLabel: 'GOOD' });
    }
  } else if (vra?.headlines) {
    for (const h of vra.headlines) {
      if (!h.text) continue;
      assets.push({ text: h.text, pinned: null, performanceLabel: 'GOOD' });
    }
  }

  const creativeType =
    adObj.type === 'PERFORMANCE_MAX_AD'
      ? 'PMAX_ASSET_GROUP'
      : adObj.type === 'RESPONSIVE_DISPLAY_AD' || Boolean(rda)
        ? 'RESPONSIVE_DISPLAY'
        : adObj.type === 'VIDEO_RESPONSIVE_AD' || Boolean(vra)
          ? 'YOUTUBE_VIDEO'
          : 'RSA';

  const creative: CreativeDomain = {
    accountExternalId,
    platform: 'GOOGLE',
    externalId: creativeExternalId,
    type: creativeType,
    name: adObj.name ?? `${creativeType} ${adObj.id}`,
    headline:
      rsa?.headlines?.[0]?.text ??
      rda?.headlines?.[0]?.text ??
      vra?.headlines?.[0]?.text ??
      null,
    body:
      rsa?.descriptions?.[0]?.text ??
      rda?.descriptions?.[0]?.text ??
      vra?.descriptions?.[0]?.text ??
      null,
    callToAction: null,
    landingUrl: adObj.finalUrls?.[0] ?? null,
    mediaUrl: null,
    thumbnailUrl: null,
    assets: assets.length > 0 ? assets : null,
  };

  const approval = row.adGroupAd?.policySummary?.approvalStatus;
  const ad: AdDomain = {
    adGroupExternalId: agId,
    creativeExternalId,
    platform: 'GOOGLE',
    externalId: compositeAdId,
    name: adObj.name ?? `Ad ${adObj.id}`,
    status: approval === 'DISAPPROVED' ? 'DISAPPROVED' : mapGoogleStatus(row.adGroupAd?.status),
    qualityRanking: null,
    engagementRanking: null,
    conversionRanking: null,
    disapprovalReason: approval === 'DISAPPROVED' ? 'POLICY_DISAPPROVED' : null,
  };

  return { ad, creative };
}

function parseAverageCpcMicros(value?: number | string): bigint | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? BigInt(Math.round(value)) : null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (/^-?\d+$/.test(trimmed)) {
    return parseMicros(trimmed);
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? BigInt(Math.round(parsed)) : null;
}

export function normalizeGoogleKeyword(row: GoogleGaqlRow): KeywordDomain | null {
  const agId = row.adGroup?.id;
  const crit = row.adGroupCriterion;
  if (!agId || !crit?.criterionId || !crit.keyword?.text) return null;

  return {
    adGroupExternalId: agId,
    externalId: `${agId}~${crit.criterionId}`,
    text: crit.keyword.text,
    matchType: mapMatchType(crit.keyword.matchType),
    status: mapGoogleStatus(crit.status),
    qualityScore: crit.qualityInfo?.qualityScore ?? null,
    expectedCtr: mapQualityRating(crit.qualityInfo?.searchPredictedCtr),
    adRelevance: mapQualityRating(crit.qualityInfo?.creativeQualityScore),
    landingPageExperience: mapQualityRating(crit.qualityInfo?.postClickQualityScore),
    avgCpcMicros: parseAverageCpcMicros(row.metrics?.averageCpc),
  };
}

export function normalizeGoogleNegativeKeyword(row: GoogleGaqlRow): NegativeKeywordDomain | null {
  const cmpId = row.campaign?.id;
  const crit = row.campaignCriterion;
  if (!cmpId || !crit?.criterionId || !crit.keyword?.text) return null;
  return {
    campaignExternalId: cmpId,
    externalId: `${cmpId}~${crit.criterionId}`,
    text: crit.keyword.text,
    matchType: mapMatchType(crit.keyword.matchType),
    source: 'manual',
  };
}

export function normalizeGoogleMetricRow(
  row: GoogleGaqlRow,
  accountExternalId: string,
  currency: string,
  level: EntityType,
): MetricRow | null {
  const date = row.segments?.date;
  const m = row.metrics;
  if (!date || !m) return null;

  let entityExternalId: string | undefined;
  if (level === 'CAMPAIGN') entityExternalId = row.campaign?.id;
  else if (level === 'AD_GROUP') entityExternalId = row.adGroup?.id;
  else if (level === 'AD') {
    const adId = row.adGroupAd?.ad?.id;
    entityExternalId = adId ? (row.adGroup?.id ? `${row.adGroup.id}~${adId}` : adId) : undefined;
  } else if (level === 'KEYWORD') {
    const critId = row.adGroupCriterion?.criterionId;
    entityExternalId = critId ? (row.adGroup?.id ? `${row.adGroup.id}~${critId}` : critId) : undefined;
  } else entityExternalId = accountExternalId;

  if (!entityExternalId) return null;

  const impressions = Math.max(0, Number.parseInt(m.impressions ?? '0', 10) || 0);
  const rawClicks = Math.max(0, Number.parseInt(m.clicks ?? '0', 10) || 0);
  // Enforce invariant I3 (clicks <= impressions) against transient platform reporting quirks
  const clicks = Math.min(impressions, rawClicks);
  const costMicros = m.costMicros ? parseMicros(m.costMicros) : 0n;
  const conversionsNum = Number(m.conversions ?? 0);
  const convValStr = String(m.conversionsValue ?? '0');
  const conversionValueMicros = decimalStringToMicros(convValStr);

  const rawVideoViews = Math.max(0, Number.parseInt(m.videoTrueviewViews ?? '0', 10) || 0);
  const hasVideoMetrics = rawVideoViews > 0 || m.videoQuartileP25Rate !== undefined;
  const videoP25 = hasVideoMetrics ? Math.round(impressions * clampRate(m.videoQuartileP25Rate)) : null;
  const videoP50 =
    hasVideoMetrics && videoP25 !== null
      ? Math.min(videoP25, Math.round(impressions * clampRate(m.videoQuartileP50Rate)))
      : null;
  const videoP75 =
    hasVideoMetrics && videoP50 !== null
      ? Math.min(videoP50, Math.round(impressions * clampRate(m.videoQuartileP75Rate)))
      : null;
  const videoP100 =
    hasVideoMetrics && videoP75 !== null
      ? Math.min(videoP75, Math.round(impressions * clampRate(m.videoQuartileP100Rate)))
      : null;
  const thruPlays = hasVideoMetrics ? rawVideoViews : null;
  const videoViews3s =
    hasVideoMetrics && videoP25 !== null ? Math.max(rawVideoViews, videoP25) : null;

  return {
    accountExternalId,
    platform: 'GOOGLE',
    entityType: level,
    entityExternalId,
    campaignExternalId: row.campaign?.id ?? null,
    date,
    currency,
    impressions,
    clicks,
    costMicros: costMicros >= 0n ? costMicros : 0n,
    conversions: Math.max(0, conversionsNum).toFixed(4),
    conversionValueMicros: conversionValueMicros >= 0n ? conversionValueMicros : 0n,
    videoViews3s,
    thruPlays,
    videoP25,
    videoP50,
    videoP75,
    videoP100,
    impressionShare: clampShare(m.searchImpressionShare),
    lostIsBudget: clampShare(m.searchBudgetLostImpressionShare),
    lostIsRank: clampShare(m.searchRankLostImpressionShare),
  };
}

const GOOGLE_DOW_MAP: Record<string, string> = {
  MONDAY: 'mon',
  TUESDAY: 'tue',
  WEDNESDAY: 'wed',
  THURSDAY: 'thu',
  FRIDAY: 'fri',
  SATURDAY: 'sat',
  SUNDAY: 'sun',
};

export const GOOGLE_COUNTRY_CRITERION_MAP: Record<string, string> = {
  '2036': 'AU',
  '2050': 'BD',
  '2124': 'CA',
  '2250': 'FR',
  '2276': 'DE',
  '2356': 'IN',
  '2360': 'ID',
  '2392': 'JP',
  '2458': 'MY',
  '2586': 'PK',
  '2682': 'SA',
  '2702': 'SG',
  '2764': 'TH',
  '2784': 'AE',
  '2826': 'GB',
  '2840': 'US',
};

const ISO_TO_GOOGLE_COUNTRY_CRITERION: Record<string, string> = Object.fromEntries(
  Object.entries(GOOGLE_COUNTRY_CRITERION_MAP).map(([id, code]) => [code, id]),
);

export function resolveGoogleCountryCriterionId(codeOrId: string): string | null {
  const trimmed = codeOrId.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  return ISO_TO_GOOGLE_COUNTRY_CRITERION[trimmed.toUpperCase()] ?? null;
}

function mapGoogleCountryCriterionId(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (trimmed.length === 0) return 'UNKNOWN';
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  return GOOGLE_COUNTRY_CRITERION_MAP[trimmed] ?? `GEO_${trimmed}`;
}

export function normalizeGoogleBreakdownRow(
  row: GoogleGaqlRow,
  accountExternalId: string,
  breakdownType: BreakdownType,
): BreakdownRow | null {
  const date = row.segments?.date;
  const cmpId = row.campaign?.id;
  const m = row.metrics;
  if (!date || !cmpId || !m) return null;

  let breakdownValue = 'unknown';
  if (breakdownType === 'DEVICE') {
    breakdownValue = (row.segments?.device ?? 'other').toLowerCase();
  } else if (breakdownType === 'NETWORK') {
    breakdownValue = (row.segments?.adNetworkType ?? 'SEARCH').toUpperCase();
  } else if (breakdownType === 'COUNTRY') {
    breakdownValue = mapGoogleCountryCriterionId(row.geographicView?.countryCriterionId);
  } else if (breakdownType === 'REGION') {
    const rawRegion = (row.segments?.geoTargetRegion ?? '').trim();
    const stripped = rawRegion.startsWith('geoTargetConstants/')
      ? rawRegion.slice('geoTargetConstants/'.length)
      : rawRegion;
    breakdownValue = stripped.length > 0 ? stripped : 'unknown';
  } else if (breakdownType === 'HOUR_OF_DAY') {
    breakdownValue = String(row.segments?.hour ?? 0).padStart(2, '0');
  } else if (breakdownType === 'DAY_OF_WEEK') {
    breakdownValue = GOOGLE_DOW_MAP[row.segments?.dayOfWeek ?? ''] ?? 'mon';
  } else if (breakdownType === 'HOUR_X_DAY') {
    const dow = GOOGLE_DOW_MAP[row.segments?.dayOfWeek ?? ''] ?? 'mon';
    const hr = String(row.segments?.hour ?? 0).padStart(2, '0');
    breakdownValue = `${dow}|${hr}`;
  }

  const impressions = Math.max(0, Number.parseInt(m.impressions ?? '0', 10) || 0);
  const clicks = Math.min(impressions, Math.max(0, Number.parseInt(m.clicks ?? '0', 10) || 0));
  const costMicros = m.costMicros ? parseMicros(m.costMicros) : 0n;
  const conversionsNum = Number(m.conversions ?? 0);
  const conversionValueMicros = decimalStringToMicros(String(m.conversionsValue ?? '0'));

  return {
    accountExternalId,
    platform: 'GOOGLE',
    entityType: 'CAMPAIGN',
    entityExternalId: cmpId,
    campaignExternalId: cmpId,
    date,
    breakdownType,
    breakdownValue,
    impressions,
    clicks,
    costMicros: costMicros >= 0n ? costMicros : 0n,
    conversions: Math.max(0, conversionsNum).toFixed(4),
    conversionValueMicros: conversionValueMicros >= 0n ? conversionValueMicros : 0n,
  };
}

export function normalizeGoogleSearchTermRow(row: GoogleGaqlRow): SearchTermRow | null {
  const date = row.segments?.date;
  const cmpId = row.campaign?.id;
  const agId = row.adGroup?.id;
  const term = row.searchTermView?.searchTerm;
  const m = row.metrics;
  if (!date || !cmpId || !agId || !term || !m) return null;

  const impressions = Math.max(0, Number.parseInt(m.impressions ?? '0', 10) || 0);
  const clicks = Math.min(impressions, Math.max(0, Number.parseInt(m.clicks ?? '0', 10) || 0));
  const costMicros = m.costMicros ? parseMicros(m.costMicros) : 0n;
  const conversionsNum = Number(m.conversions ?? 0);
  const conversionValueMicros = decimalStringToMicros(String(m.conversionsValue ?? '0'));

  return {
    campaignExternalId: cmpId,
    adGroupExternalId: agId,
    date,
    term,
    matchType: mapMatchType(row.segments?.searchTermMatchType),
    impressions,
    clicks,
    costMicros: costMicros >= 0n ? costMicros : 0n,
    conversions: Math.max(0, conversionsNum).toFixed(4),
    conversionValueMicros: conversionValueMicros >= 0n ? conversionValueMicros : 0n,
  };
}

export function normalizeGoogleAuctionInsightRow(row: GoogleGaqlRow): AuctionInsightRow | null {
  const date = row.segments?.date;
  const cmpId = row.campaign?.id;
  const domain = row.segments?.auctionInsightDomain;
  const m = row.metrics;
  if (!date || !cmpId || !domain || !m) return null;

  return {
    campaignExternalId: cmpId,
    date,
    competitorDomain: domain,
    impressionShare: clampShare(m.auctionInsightSearchImpressionShare) ?? '0.0000',
    overlapRate: clampShare(m.auctionInsightSearchOverlapRate) ?? '0.0000',
    outrankingShare: clampShare(m.auctionInsightSearchOutrankingShare) ?? '0.0000',
  };
}
