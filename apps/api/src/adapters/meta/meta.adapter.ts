import { EntityStatus, Money, parseMicros, Platform } from '@adpilot/shared';
import { AuthError, NotSupportedError, PermissionError } from '../../common/errors/adpilot.error';
import {
  AccountStructure,
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  ConnectionCheckItem,
  ConnectionReport,
  CreativeDomain,
  DraftPayload,
  ExternalRef,
  MetricQuery,
  MetricRow,
  QualityQuery,
  QualityRow,
  SearchTermRow,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { PlatformAdapter } from '../platform-adapter.interface';
import { ensureMetaActPrefix, MetaAdsClient, MetaAdsClientOptions } from './meta.client';
import {
  mapEntityStatusToMeta,
  microsToMetaMinorUnits,
  normalizeMetaAccount,
  normalizeMetaAd,
  normalizeMetaAdSet,
  normalizeMetaCampaign,
  normalizeMetaCreative,
  normalizeMetaInsightRow,
  normalizeMetaBreakdownRow,
} from './meta.normalizer';
import {
  MetaAdAccountRaw,
  MetaAdRaw,
  MetaAdSetRaw,
  MetaAdsCredentials,
  MetaCampaignRaw,
  MetaPermissionRaw,
} from './meta.types';

const REQUIRED_META_SCOPES = ['ads_read', 'ads_management'] as const;

export class MetaAdapter implements PlatformAdapter {
  public readonly platform: Platform = 'META';
  private readonly client: MetaAdsClient;
  private readonly credentials: MetaAdsCredentials;

  constructor(options: MetaAdsClientOptions) {
    this.credentials = options.credentials;
    this.client = new MetaAdsClient(options);
  }

  async listAccounts(): Promise<AdAccountDomain[]> {
    const actId = ensureMetaActPrefix(this.credentials.adAccountId);
    const raw = await this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
      fields: 'id,name,currency,timezone_name,account_status',
    });
    return [normalizeMetaAccount(raw)];
  }

  async listStructure(accountExternalId: string): Promise<AccountStructure> {
    const actId = ensureMetaActPrefix(accountExternalId);

    const [accountRaw, campaignsRaw, adSetsRaw, adsRaw] = await Promise.all([
      this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
        fields: 'id,name,currency,timezone_name,account_status',
      }),
      this.client.paginateAll<MetaCampaignRaw>(`/${actId}/campaigns`, {
        fields: 'id,name,objective,status,effective_status,daily_budget,bid_strategy,start_time,stop_time',
        limit: '200',
      }),
      this.client.paginateAll<MetaAdSetRaw>(`/${actId}/adsets`, {
        fields: 'id,campaign_id,name,status,effective_status,daily_budget,bid_amount,targeting,learning_stage_info',
        limit: '200',
      }),
      this.client.paginateAll<MetaAdRaw>(`/${actId}/ads`, {
        fields:
          'id,adset_id,name,status,effective_status,quality_ranking,engagement_rate_ranking,conversion_rate_ranking,issues_info,creative{id,name,title,body,call_to_action_type,link_url,image_url,thumbnail_url,video_id,object_type}',
        limit: '200',
      }),
    ]);

    const account = normalizeMetaAccount(accountRaw);
    const campaigns = campaignsRaw.map((c) => normalizeMetaCampaign(c, account.externalId));
    const adGroups = adSetsRaw
      .map((s) => normalizeMetaAdSet(s))
      .filter((g): g is AdGroupDomain => g !== null);

    const creativesMap = new Map<string, CreativeDomain>();
    const ads: AdDomain[] = [];
    for (const rawAd of adsRaw) {
      if (rawAd.creative?.id && !creativesMap.has(rawAd.creative.id)) {
        creativesMap.set(
          rawAd.creative.id,
          normalizeMetaCreative(rawAd.creative, account.externalId),
        );
      }
      const normAd = normalizeMetaAd(rawAd);
      if (normAd) ads.push(normAd);
    }

    return {
      account,
      campaigns,
      adGroups,
      creatives: Array.from(creativesMap.values()),
      ads,
      keywords: [],
      negativeKeywords: [],
    };
  }

  async fetchMetrics(q: MetricQuery): Promise<MetricRow[]> {
    const level = q.level ?? 'CAMPAIGN';
    if (level === 'KEYWORD') {
      throw new NotSupportedError('Keyword-level metrics are not supported on platform META.');
    }

    const metaLevel =
      level === 'AD_GROUP' ? 'adset' : level === 'AD' ? 'ad' : level === 'ACCOUNT' ? 'account' : 'campaign';

    const actId = ensureMetaActPrefix(q.accountExternalId);
    const account = await this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
      fields: 'id,currency',
    });
    const currency = (account.currency ?? 'USD').toUpperCase();

    const rowsRaw = await this.client.fetchInsightsAsync(actId, {
      level: metaLevel,
      time_increment: 1,
      time_range: { since: q.from, until: q.to },
      fields: [
        'date_start',
        'campaign_id',
        'adset_id',
        'ad_id',
        'impressions',
        'clicks',
        'spend',
        'reach',
        'frequency',
        'actions',
        'action_values',
        'video_play_actions',
        'video_thruplay_watched_actions',
        'video_p25_watched_actions',
        'video_p50_watched_actions',
        'video_p75_watched_actions',
        'video_p100_watched_actions',
      ].join(','),
    });

    return rowsRaw
      .map((r) =>
        normalizeMetaInsightRow(
          r,
          actId,
          currency,
          level,
          this.credentials.conversionActionType,
        ),
      )
      .filter((r): r is MetricRow => r !== null);
  }

  async fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]> {
    const breakdownType = q.breakdownType ?? 'PLACEMENT';
    if (breakdownType === 'NETWORK') {
      throw new NotSupportedError('NETWORK breakdown is not supported on platform META.');
    }

    const metaBreakdowns: Record<string, string> = {
      DEVICE: 'device_platform',
      PLACEMENT: 'publisher_platform,platform_position',
      AGE_GENDER: 'age,gender',
      COUNTRY: 'country',
      REGION: 'region',
      HOUR_OF_DAY: 'hourly_stats_aggregated_by_advertiser_time_zone',
    };
    const breakdownParam = metaBreakdowns[breakdownType] ?? 'publisher_platform,platform_position';

    const actId = ensureMetaActPrefix(q.accountExternalId);
    const rowsRaw = await this.client.fetchInsightsAsync(actId, {
      level: 'campaign',
      time_increment: 1,
      time_range: { since: q.from, until: q.to },
      breakdowns: breakdownParam,
      fields: 'date_start,campaign_id,impressions,clicks,spend,actions,action_values',
    });

    return rowsRaw
      .map((r) =>
        normalizeMetaBreakdownRow(
          r,
          actId,
          breakdownType,
          this.credentials.conversionActionType,
        ),
      )
      .filter((r): r is BreakdownRow => r !== null);
  }

  async fetchSearchTerms(): Promise<SearchTermRow[]> {
    throw new NotSupportedError('Search terms are not supported on platform META.');
  }

  async fetchAuctionInsights(): Promise<AuctionInsightRow[]> {
    throw new NotSupportedError('Auction insights are not supported on platform META.');
  }

  async fetchQuality(q: QualityQuery): Promise<QualityRow[]> {
    const actId = ensureMetaActPrefix(q.accountExternalId);
    const adsRaw = await this.client.paginateAll<MetaAdRaw>(`/${actId}/ads`, {
      fields: 'id,quality_ranking,engagement_rate_ranking,conversion_rate_ranking',
      limit: '200',
    });

    return adsRaw.map((ad) => ({
      entityType: 'AD',
      entityExternalId: ad.id,
      platform: 'META',
      qualityRanking: ad.quality_ranking ?? null,
      engagementRanking: ad.engagement_rate_ranking ?? null,
      conversionRanking: ad.conversion_rate_ranking ?? null,
    }));
  }

  async validateDraft(draft: DraftPayload): Promise<ValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];
    const payload = draft.payload;

    if (typeof payload['name'] !== 'string' || payload['name'].trim().length === 0) {
      errors.push({ path: 'name', code: 'REQUIRED', message: 'Campaign name is required.' });
    }
    if (draft.kind === 'CAMPAIGN' && typeof payload['objective'] !== 'string') {
      errors.push({
        path: 'objective',
        code: 'REQUIRED',
        message: 'Meta campaign objective is required (e.g. OUTCOME_SALES).',
      });
    }

    const specialCategories = payload['specialAdCategories'];
    if (Array.isArray(specialCategories) && specialCategories.length > 0) {
      warnings.push({
        path: 'specialAdCategories',
        code: 'SPECIAL_AD_CATEGORY_RESTRICTIONS',
        message: 'Special Ad Categories restrict age, gender, and ZIP code targeting on Meta.',
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async createCampaign(draft: DraftPayload): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const budgetMicros = parseMicros(String(payload['dailyBudgetMicros'] ?? '0'));

    // Non-negotiable rule: ALWAYS create campaigns in PAUSED state
    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/campaigns`,
      undefined,
      {
        name: String(payload['name']),
        objective: String(payload['objective'] ?? 'OUTCOME_SALES'),
        status: 'PAUSED',
        special_ad_categories: Array.isArray(payload['specialAdCategories'])
          ? payload['specialAdCategories']
          : [],
        ...(budgetMicros > 0n ? { daily_budget: microsToMetaMinorUnits(budgetMicros) } : {}),
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'CAMPAIGN',
      externalId: created.id,
    };
  }

  async createAdGroup(draft: DraftPayload): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const budgetMicros = payload['dailyBudgetMicros']
      ? parseMicros(String(payload['dailyBudgetMicros']))
      : 0n;

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/adsets`,
      undefined,
      {
        name: String(payload['name']),
        campaign_id: String(payload['campaignExternalId'] ?? ''),
        status: 'PAUSED',
        ...(budgetMicros > 0n ? { daily_budget: microsToMetaMinorUnits(budgetMicros) } : {}),
        targeting: payload['audience'] ?? {},
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'AD_GROUP',
      externalId: created.id,
    };
  }

  async createAd(draft: DraftPayload): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/ads`,
      undefined,
      {
        name: String(payload['name']),
        adset_id: String(payload['adGroupExternalId'] ?? ''),
        status: 'PAUSED',
        creative: { creative_id: String(payload['creativeExternalId'] ?? '') },
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'AD',
      externalId: created.id,
    };
  }

  async setStatus(ref: ExternalRef, status: EntityStatus): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN' && ref.entityType !== 'AD_GROUP' && ref.entityType !== 'AD') {
      throw new NotSupportedError(`MetaAdapter.setStatus not supported for ${ref.entityType}.`);
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      status: mapEntityStatusToMeta(status),
    });
  }

  async updateBudget(ref: ExternalRef, budget: Money): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN' && ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError(`MetaAdapter.updateBudget not supported for ${ref.entityType}.`);
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      daily_budget: microsToMetaMinorUnits(budget.amountMicros),
    });
  }

  async updateTargeting(ref: ExternalRef, targeting: Record<string, unknown>): Promise<void> {
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError('Meta targeting updates apply to Ad Sets (AD_GROUP) only.');
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, { targeting });
  }

  async addKeywords(): Promise<ExternalRef[]> {
    throw new NotSupportedError('Keywords are not supported on platform META.');
  }

  async addNegativeKeywords(): Promise<ExternalRef[]> {
    throw new NotSupportedError('Negative keywords are not supported on platform META.');
  }

  async removeNegativeKeyword(): Promise<void> {
    throw new NotSupportedError('Negative keywords are not supported on platform META.');
  }

  async checkConnection(): Promise<ConnectionReport> {
    const checks: ConnectionCheckItem[] = [];
    const whatToFix: string[] = [];
    let grantedScopes: string[] = [];

    // 1. Check token validity + granted scopes via /me/permissions
    try {
      const permsRes = await this.client.requestJson<{ data?: MetaPermissionRaw[] }>(
        'GET',
        '/me/permissions',
      );
      grantedScopes = (permsRes.data ?? [])
        .filter((p) => p.status === 'granted')
        .map((p) => p.permission);

      checks.push({ name: 'token_valid', ok: true });
    } catch (err) {
      checks.push({
        name: 'token_valid',
        ok: false,
        message: err instanceof Error ? err.message : 'Meta System User token invalid.',
      });
      whatToFix.push('Generate a new System User token in Meta Business Settings.');
      return {
        platform: 'META',
        status: err instanceof AuthError ? 'EXPIRED' : 'FAILED',
        grantedScopes: [],
        accessLevel: null,
        tokenExpiresAt: null,
        checks,
        whatToFix,
      };
    }

    const missingScopes = REQUIRED_META_SCOPES.filter((s) => !grantedScopes.includes(s));
    if (missingScopes.length > 0) {
      checks.push({
        name: 'required_scopes',
        ok: false,
        missing: [...missingScopes],
        message: `Meta: ${missingScopes.join(', ')} permission is missing.`,
      });
      whatToFix.push(`Grant ${missingScopes.join(', ')} to the System User.`);
    } else {
      checks.push({ name: 'required_scopes', ok: true });
    }

    // 2. Check ad account visibility
    const actId = ensureMetaActPrefix(this.credentials.adAccountId);
    let accountVisible = false;
    try {
      const account = await this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
        fields: 'id,name,currency,timezone_name,account_status',
      });
      accountVisible = Boolean(account.id);
      checks.push({ name: 'ad_account_visible', ok: accountVisible, value: account.id });
    } catch (err) {
      const msg =
        err instanceof PermissionError
          ? err.message
          : `Ad account ${actId} is not accessible with this token.`;
      checks.push({ name: 'ad_account_visible', ok: false, message: msg });
      whatToFix.push(`Assign ad account ${actId} to the System User in Meta Business Settings.`);
    }

    checks.push({ name: 'api_access_level', ok: true, value: 'STANDARD' });

    const allOk = missingScopes.length === 0 && accountVisible;
    return {
      platform: 'META',
      status: allOk ? 'HEALTHY' : 'FAILED',
      grantedScopes,
      accessLevel: 'STANDARD',
      tokenExpiresAt: null,
      checks,
      whatToFix,
    };
  }
}
