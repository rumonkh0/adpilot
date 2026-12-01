import { BreakdownType, decimalStringToMicros, EntityStatus, EntityType } from '@adpilot/shared';
import {
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  BreakdownRow,
  CampaignDomain,
  CreativeDomain,
  CreativeTypeDomain,
  MetricRow,
} from '../../domain';
import {
  MetaActionValue,
  MetaAdAccountRaw,
  MetaAdRaw,
  MetaAdSetRaw,
  MetaCampaignRaw,
  MetaCreativeRaw,
  MetaInsightRowRaw,
} from './meta.types';

const DEFAULT_PURCHASE_ACTIONS = [
  'offsite_conversion.fb_pixel_purchase',
  'purchase',
  'omni_purchase',
] as const;

export function mapMetaStatus(status?: string): EntityStatus {
  switch (status?.toUpperCase()) {
    case 'ACTIVE':
      return 'ACTIVE';
    case 'PAUSED':
    case 'CAMPAIGN_PAUSED':
    case 'ADSET_PAUSED':
      return 'PAUSED';
    case 'DELETED':
      return 'REMOVED';
    case 'ARCHIVED':
      return 'ARCHIVED';
    case 'PENDING_REVIEW':
    case 'IN_PROCESS':
      return 'PENDING_REVIEW';
    case 'DISAPPROVED':
    case 'WITH_ISSUES':
      return 'DISAPPROVED';
    default:
      return 'PAUSED';
  }
}

export function mapEntityStatusToMeta(status: EntityStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'ACTIVE';
    case 'PAUSED':
      return 'PAUSED';
    case 'REMOVED':
      return 'DELETED';
    case 'ARCHIVED':
      return 'ARCHIVED';
    default:
      return 'PAUSED';
  }
}

/**
 * Meta stores budgets in currency minor units (e.g. "5000" cents = $50.00 = 50_000_000n micros).
 */
export function metaMinorUnitsToMicros(minorUnitsStr?: string): bigint | null {
  if (!minorUnitsStr || !/^\d+$/.test(minorUnitsStr.trim())) return null;
  return BigInt(minorUnitsStr.trim()) * 10_000n;
}

export function microsToMetaMinorUnits(micros: bigint): string {
  return (micros / 10_000n).toString();
}

function extractActionMetric(
  actions: readonly MetaActionValue[] | undefined,
  preferredTypes: readonly string[],
): string | null {
  if (!actions || actions.length === 0) return null;
  for (const preferred of preferredTypes) {
    const found = actions.find((a) => a.action_type === preferred);
    if (found) return found.value;
  }
  return null;
}

function extractIntAction(actions: readonly MetaActionValue[] | undefined): number | null {
  if (!actions || actions.length === 0) return null;
  const raw = actions[0]?.value;
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeMetaAccount(raw: MetaAdAccountRaw): AdAccountDomain {
  return {
    platform: 'META',
    externalId: raw.id,
    name: raw.name ?? `Meta Account ${raw.id}`,
    currency: (raw.currency ?? 'USD').toUpperCase(),
    timezone: raw.timezone_name ?? 'UTC',
    status: raw.account_status === 1 ? 'ACTIVE' : 'PAUSED',
    managerId: null,
  };
}

export function normalizeMetaCampaign(
  raw: MetaCampaignRaw,
  accountExternalId: string,
): CampaignDomain {
  return {
    accountExternalId,
    platform: 'META',
    externalId: raw.id,
    name: raw.name ?? `Meta Campaign ${raw.id}`,
    objective: raw.objective ?? null,
    channelType: 'SOCIAL',
    status: mapMetaStatus(raw.effective_status ?? raw.status),
    dailyBudgetMicros: metaMinorUnitsToMicros(raw.daily_budget),
    lifetimeBudgetMicros: metaMinorUnitsToMicros(raw.lifetime_budget),
    biddingStrategy: raw.bid_strategy ?? null,
    startDate: raw.start_time ? raw.start_time.slice(0, 10) : null,
    endDate: raw.stop_time ? raw.stop_time.slice(0, 10) : null,
    raw: raw as unknown as Record<string, unknown>,
  };
}

export function normalizeMetaAdSet(raw: MetaAdSetRaw): AdGroupDomain | null {
  if (!raw.campaign_id) return null;
  return {
    campaignExternalId: raw.campaign_id,
    platform: 'META',
    externalId: raw.id,
    name: raw.name ?? `Ad Set ${raw.id}`,
    status: mapMetaStatus(raw.effective_status ?? raw.status),
    targeting: raw.targeting ?? null,
    dailyBudgetMicros: metaMinorUnitsToMicros(raw.daily_budget),
    lifetimeBudgetMicros: metaMinorUnitsToMicros(raw.lifetime_budget),
    bidAmountMicros: metaMinorUnitsToMicros(raw.bid_amount),
    learningStatus: raw.learning_stage_info?.status ?? null,
  };
}

export function normalizeMetaCreative(
  raw: MetaCreativeRaw,
  accountExternalId: string,
): CreativeDomain {
  let type: CreativeTypeDomain = 'IMAGE';
  if (raw.video_id || raw.object_type === 'VIDEO') {
    type = 'VIDEO';
  } else if (raw.object_type === 'SHARE' || raw.object_type === 'CAROUSEL') {
    type = 'CAROUSEL';
  }

  return {
    accountExternalId,
    platform: 'META',
    externalId: raw.id,
    type,
    name: raw.name ?? `Creative ${raw.id}`,
    headline: raw.title ?? null,
    body: raw.body ?? null,
    callToAction: raw.call_to_action_type ?? null,
    landingUrl: raw.link_url ?? null,
    mediaUrl: raw.image_url ?? null,
    thumbnailUrl: raw.thumbnail_url ?? null,
    assets: null,
  };
}

export function normalizeMetaAd(raw: MetaAdRaw): AdDomain | null {
  if (!raw.adset_id) return null;
  return {
    adGroupExternalId: raw.adset_id,
    creativeExternalId: raw.creative?.id ?? null,
    platform: 'META',
    externalId: raw.id,
    name: raw.name ?? `Ad ${raw.id}`,
    status: mapMetaStatus(raw.effective_status ?? raw.status),
    qualityRanking: raw.quality_ranking ?? null,
    engagementRanking: raw.engagement_rate_ranking ?? null,
    conversionRanking: raw.conversion_rate_ranking ?? null,
    disapprovalReason: raw.issues_info?.[0]?.error_summary ?? null,
  };
}

export function normalizeMetaInsightRow(
  raw: MetaInsightRowRaw,
  accountExternalId: string,
  currency: string,
  level: EntityType,
  conversionActionType?: string,
): MetricRow | null {
  const date = raw.date_start;
  if (!date) return null;

  let entityExternalId: string | undefined;
  if (level === 'CAMPAIGN') entityExternalId = raw.campaign_id;
  else if (level === 'AD_GROUP') entityExternalId = raw.adset_id;
  else if (level === 'AD') entityExternalId = raw.ad_id;
  else entityExternalId = accountExternalId;

  if (!entityExternalId) return null;

  const impressions = Math.max(0, Number.parseInt(raw.impressions ?? '0', 10) || 0);
  const rawClicks = Math.max(0, Number.parseInt(raw.clicks ?? '0', 10) || 0);
  const clicks = Math.min(impressions, rawClicks);

  // Convert Meta decimal string spend ("42.75") -> BigInt micros (42_750_000n) without float
  const costMicros = raw.spend ? decimalStringToMicros(raw.spend) : 0n;

  const preferredActions = conversionActionType
    ? [conversionActionType, ...DEFAULT_PURCHASE_ACTIONS]
    : [...DEFAULT_PURCHASE_ACTIONS];

  const convStr = extractActionMetric(raw.actions, preferredActions);
  const convValStr = extractActionMetric(raw.action_values, preferredActions);
  const conversions = convStr ? Math.max(0, Number(convStr)).toFixed(4) : '0.0000';
  const conversionValueMicros = convValStr ? decimalStringToMicros(convValStr) : 0n;

  const reach = raw.reach ? Math.max(0, Number.parseInt(raw.reach, 10) || 0) : null;
  const frequency = raw.frequency ? Math.max(0, Number(raw.frequency)).toFixed(4) : null;

  return {
    accountExternalId,
    platform: 'META',
    entityType: level,
    entityExternalId,
    campaignExternalId: raw.campaign_id ?? null,
    date,
    currency,
    impressions,
    clicks,
    costMicros: costMicros >= 0n ? costMicros : 0n,
    conversions,
    conversionValueMicros: conversionValueMicros >= 0n ? conversionValueMicros : 0n,
    reach,
    frequency,
    videoViews3s: extractIntAction(raw.video_play_actions),
    thruPlays: extractIntAction(raw.video_thruplay_watched_actions),
    videoP25: extractIntAction(raw.video_p25_watched_actions),
    videoP50: extractIntAction(raw.video_p50_watched_actions),
    videoP75: extractIntAction(raw.video_p75_watched_actions),
    videoP100: extractIntAction(raw.video_p100_watched_actions),
  };
}

export function normalizeMetaBreakdownRow(
  raw: MetaInsightRowRaw,
  accountExternalId: string,
  breakdownType: BreakdownType,
  conversionActionType?: string,
): BreakdownRow | null {
  const date = raw.date_start;
  const cmpId = raw.campaign_id;
  if (!date || !cmpId) return null;

  let breakdownValue = 'unknown';
  if (breakdownType === 'DEVICE') {
    breakdownValue = (raw.device_platform ?? 'unknown').toLowerCase();
  } else if (breakdownType === 'PLACEMENT') {
    const pub = (raw.publisher_platform ?? 'facebook').toLowerCase();
    const pos = (raw.platform_position ?? 'feed').toLowerCase();
    breakdownValue = `${pub}_${pos}`;
  } else if (breakdownType === 'AGE_GENDER') {
    const age = raw.age ?? 'unknown';
    const gender = (raw.gender ?? 'unknown').toLowerCase();
    breakdownValue = `${age}|${gender}`;
  } else if (breakdownType === 'COUNTRY') {
    breakdownValue = (raw.country ?? 'UNKNOWN').toUpperCase();
  } else if (breakdownType === 'REGION') {
    breakdownValue = raw.region ?? 'unknown';
  } else if (breakdownType === 'HOUR_OF_DAY') {
    const range = raw.hourly_stats_aggregated_by_advertiser_time_zone ?? '00:00:00';
    breakdownValue = range.slice(0, 2);
  }

  const impressions = Math.max(0, Number.parseInt(raw.impressions ?? '0', 10) || 0);
  const clicks = Math.min(impressions, Math.max(0, Number.parseInt(raw.clicks ?? '0', 10) || 0));
  const costMicros = raw.spend ? decimalStringToMicros(raw.spend) : 0n;

  const preferredActions = conversionActionType
    ? [conversionActionType, ...DEFAULT_PURCHASE_ACTIONS]
    : [...DEFAULT_PURCHASE_ACTIONS];

  const convStr = extractActionMetric(raw.actions, preferredActions);
  const convValStr = extractActionMetric(raw.action_values, preferredActions);

  return {
    accountExternalId,
    platform: 'META',
    entityType: 'CAMPAIGN',
    entityExternalId: cmpId,
    campaignExternalId: cmpId,
    date,
    breakdownType,
    breakdownValue,
    impressions,
    clicks,
    costMicros: costMicros >= 0n ? costMicros : 0n,
    conversions: convStr ? Math.max(0, Number(convStr)).toFixed(4) : '0.0000',
    conversionValueMicros: convValStr ? decimalStringToMicros(convValStr) : 0n,
  };
}
