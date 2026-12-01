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

  const creativeExternalId = `google-cr-${adObj.id}`;
  const rsa = adObj.responsiveSearchAd;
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
  }

  const creative: CreativeDomain = {
    accountExternalId,
    platform: 'GOOGLE',
    externalId: creativeExternalId,
    type: adObj.type === 'PERFORMANCE_MAX_AD' ? 'PMAX_ASSET_GROUP' : 'RSA',
    name: adObj.name ?? `RSA ${adObj.id}`,
    headline: rsa?.headlines?.[0]?.text ?? null,
    body: rsa?.descriptions?.[0]?.text ?? null,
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
    externalId: adObj.id,
    name: adObj.name ?? `Ad ${adObj.id}`,
    status: approval === 'DISAPPROVED' ? 'DISAPPROVED' : mapGoogleStatus(row.adGroupAd?.status),
    qualityRanking: null,
    engagementRanking: null,
    conversionRanking: null,
    disapprovalReason: approval === 'DISAPPROVED' ? 'POLICY_DISAPPROVED' : null,
  };

  return { ad, creative };
}

export function normalizeGoogleKeyword(row: GoogleGaqlRow): KeywordDomain | null {
  const agId = row.adGroup?.id;
  const crit = row.adGroupCriterion;
  if (!agId || !crit?.criterionId || !crit.keyword?.text) return null;

  return {
    adGroupExternalId: agId,
    externalId: crit.criterionId,
    text: crit.keyword.text,
    matchType: mapMatchType(crit.keyword.matchType),
    status: mapGoogleStatus(crit.status),
    qualityScore: crit.qualityInfo?.qualityScore ?? null,
    expectedCtr: mapQualityRating(crit.qualityInfo?.searchPredictedCtr),
    adRelevance: mapQualityRating(crit.qualityInfo?.creativeQualityScore),
    landingPageExperience: mapQualityRating(crit.qualityInfo?.postClickQualityScore),
    avgCpcMicros: row.metrics?.averageCpc ? parseMicros(row.metrics.averageCpc) : null,
  };
}

export function normalizeGoogleNegativeKeyword(row: GoogleGaqlRow): NegativeKeywordDomain | null {
  const cmpId = row.campaign?.id;
  const crit = row.campaignCriterion;
  if (!cmpId || !crit?.criterionId || !crit.keyword?.text) return null;
  return {
    campaignExternalId: cmpId,
    externalId: crit.criterionId,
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
  else if (level === 'AD') entityExternalId = row.adGroupAd?.ad?.id;
  else if (level === 'KEYWORD') entityExternalId = row.adGroupCriterion?.criterionId;
  else entityExternalId = accountExternalId;

  if (!entityExternalId) return null;

  const impressions = Math.max(0, Number.parseInt(m.impressions ?? '0', 10) || 0);
  const rawClicks = Math.max(0, Number.parseInt(m.clicks ?? '0', 10) || 0);
  // Enforce invariant I3 (clicks <= impressions) against transient platform reporting quirks
  const clicks = Math.min(impressions, rawClicks);
  const costMicros = m.costMicros ? parseMicros(m.costMicros) : 0n;
  const conversionsNum = Number(m.conversions ?? 0);
  const convValStr = String(m.conversionsValue ?? '0');
  const conversionValueMicros = decimalStringToMicros(convValStr);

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
