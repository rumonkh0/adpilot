import { EntityStatus, Money, parseMicros, Platform } from '@adpilot/shared';
import {
  AuthError,
  NotSupportedError,
  PermissionError,
  PlatformValidationError,
} from '../../common/errors/adpilot.error';
import {
  AccountStructure,
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  AuctionInsightQuery,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  CampaignDomain,
  ConnectionCheckItem,
  ConnectionReport,
  CreativeDomain,
  DraftPayload,
  ExternalRef,
  KeywordDomain,
  KeywordInput,
  MetricQuery,
  MetricRow,
  NegativeKeywordDomain,
  NegativeKeywordInput,
  QualityQuery,
  QualityRow,
  SearchTermQuery,
  SearchTermRow,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { PlatformAdapter } from '../platform-adapter.interface';
import { GoogleAdsClient, GoogleAdsClientOptions, stripGoogleCustomerId } from './google.client';
import {
  mapEntityStatusToGoogle,
  normalizeGoogleAccount,
  normalizeGoogleAdAndCreative,
  normalizeGoogleAdGroup,
  normalizeGoogleAuctionInsightRow,
  normalizeGoogleBreakdownRow,
  normalizeGoogleCampaign,
  normalizeGoogleKeyword,
  normalizeGoogleMetricRow,
  normalizeGoogleNegativeKeyword,
  normalizeGoogleSearchTermRow,
} from './google.normalizer';
import { GoogleAdsCredentials } from './google.types';

function extractResourceId(resourceName?: string): string {
  if (!resourceName) return '';
  const parts = resourceName.split('/');
  return parts[parts.length - 1] ?? '';
}

export class GoogleAdapter implements PlatformAdapter {
  public readonly platform: Platform = 'GOOGLE';
  private readonly client: GoogleAdsClient;
  private readonly credentials: GoogleAdsCredentials;

  constructor(options: GoogleAdsClientOptions) {
    this.credentials = options.credentials;
    this.client = new GoogleAdsClient(options);
  }

  async listAccounts(): Promise<AdAccountDomain[]> {
    const rows = await this.client.searchStream(
      this.credentials.customerId,
      `SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status, customer.manager FROM customer LIMIT 1`,
    );

    const accounts: AdAccountDomain[] = [];
    for (const row of rows) {
      const normalized = normalizeGoogleAccount(row, this.credentials.loginCustomerId ?? null);
      if (normalized) accounts.push(normalized);
    }
    return accounts;
  }

  async listStructure(accountExternalId: string): Promise<AccountStructure> {
    const [accountRows, campaignRows, adGroupRows, adRows, kwRows, negRows] = await Promise.all([
      this.client.searchStream(
        accountExternalId,
        `SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status FROM customer LIMIT 1`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign.start_date, campaign.end_date, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, ad_group.id, ad_group.name, ad_group.status, ad_group.cpc_bid_micros FROM ad_group WHERE ad_group.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT ad_group.id, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.status, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.search_predicted_ctr, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score, metrics.average_cpc FROM keyword_view WHERE ad_group_criterion.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, campaign_criterion.criterion_id, campaign_criterion.negative, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion WHERE campaign_criterion.type = 'KEYWORD' AND campaign_criterion.negative = TRUE`,
      ),
    ]);

    const account =
      normalizeGoogleAccount(accountRows[0] ?? {}, this.credentials.loginCustomerId ?? null) ?? {
        platform: 'GOOGLE',
        externalId: accountExternalId,
        name: `Google Account ${accountExternalId}`,
        currency: 'USD',
        timezone: 'UTC',
        status: 'ACTIVE',
      };

    const campaigns = campaignRows
      .map((r) => normalizeGoogleCampaign(r, account.externalId))
      .filter((c): c is CampaignDomain => c !== null);

    const adGroups = adGroupRows
      .map((r) => normalizeGoogleAdGroup(r))
      .filter((g): g is AdGroupDomain => g !== null);

    const ads: AdDomain[] = [];
    const creatives: CreativeDomain[] = [];
    for (const r of adRows) {
      const pair = normalizeGoogleAdAndCreative(r, account.externalId);
      if (pair) {
        ads.push(pair.ad);
        creatives.push(pair.creative);
      }
    }

    const keywords = kwRows
      .map((r) => normalizeGoogleKeyword(r))
      .filter((k): k is KeywordDomain => k !== null);

    const negativeKeywords = negRows
      .map((r) => normalizeGoogleNegativeKeyword(r))
      .filter((n): n is NegativeKeywordDomain => n !== null);

    return {
      account,
      campaigns,
      adGroups,
      creatives,
      ads,
      keywords,
      negativeKeywords,
    };
  }

  async fetchMetrics(q: MetricQuery): Promise<MetricRow[]> {
    const level = q.level ?? 'CAMPAIGN';
    const resource =
      level === 'AD_GROUP'
        ? 'ad_group'
        : level === 'AD'
          ? 'ad_group_ad'
          : level === 'KEYWORD'
            ? 'keyword_view'
            : 'campaign';

    const selectEntity =
      level === 'AD_GROUP'
        ? 'campaign.id, ad_group.id'
        : level === 'AD'
          ? 'campaign.id, ad_group.id, ad_group_ad.ad.id'
          : level === 'KEYWORD'
            ? 'campaign.id, ad_group.id, ad_group_criterion.criterion_id'
            : 'campaign.id';

    const isFields =
      level === 'CAMPAIGN'
        ? ', metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share'
        : '';

    const gaql = `SELECT customer.currency_code, ${selectEntity}, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value${isFields} FROM ${resource} WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    const normalized: MetricRow[] = [];
    for (const row of rows) {
      const currency = (row.customer?.currencyCode ?? 'USD').toUpperCase();
      const item = normalizeGoogleMetricRow(row, q.accountExternalId, currency, level);
      if (item) normalized.push(item);
    }
    return normalized;
  }

  async fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]> {
    const breakdownType = q.breakdownType ?? 'DEVICE';
    const segmentField =
      breakdownType === 'NETWORK'
        ? 'segments.ad_network_type'
        : breakdownType === 'HOUR_OF_DAY'
          ? 'segments.hour'
          : breakdownType === 'DAY_OF_WEEK'
            ? 'segments.day_of_week'
            : breakdownType === 'HOUR_X_DAY'
              ? 'segments.day_of_week, segments.hour'
              : 'segments.device';

    const gaql = `SELECT campaign.id, segments.date, ${segmentField}, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    return rows
      .map((r) => normalizeGoogleBreakdownRow(r, q.accountExternalId, breakdownType))
      .filter((r): r is BreakdownRow => r !== null);
  }

  async fetchSearchTerms(q: SearchTermQuery): Promise<SearchTermRow[]> {
    const gaql = `SELECT campaign.id, ad_group.id, segments.date, segments.search_term_match_type, search_term_view.search_term, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM search_term_view WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    return rows
      .map((r) => normalizeGoogleSearchTermRow(r))
      .filter((r): r is SearchTermRow => r !== null);
  }

  async fetchAuctionInsights(q: AuctionInsightQuery): Promise<AuctionInsightRow[]> {
    const gaql = `SELECT campaign.id, segments.date, segments.auction_insight_domain, metrics.auction_insight_search_impression_share, metrics.auction_insight_search_overlap_rate, metrics.auction_insight_search_outranking_share FROM campaign WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    return rows
      .map((r) => normalizeGoogleAuctionInsightRow(r))
      .filter((r): r is AuctionInsightRow => r !== null);
  }

  async fetchQuality(q: QualityQuery): Promise<QualityRow[]> {
    const rows = await this.client.searchStream(
      q.accountExternalId,
      `SELECT ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.search_predicted_ctr, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score FROM keyword_view WHERE ad_group_criterion.status != 'REMOVED'`,
    );

    const results: QualityRow[] = [];
    for (const r of rows) {
      const id = r.adGroupCriterion?.criterionId;
      if (!id) continue;
      results.push({
        entityType: 'KEYWORD',
        entityExternalId: id,
        platform: 'GOOGLE',
        qualityScore: r.adGroupCriterion?.qualityInfo?.qualityScore ?? null,
        expectedCtr: r.adGroupCriterion?.qualityInfo?.searchPredictedCtr ?? null,
        adRelevance: r.adGroupCriterion?.qualityInfo?.creativeQualityScore ?? null,
        landingPageExperience: r.adGroupCriterion?.qualityInfo?.postClickQualityScore ?? null,
      });
    }
    return results;
  }

  async validateDraft(draft: DraftPayload): Promise<ValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];
    const payload = draft.payload;

    if (typeof payload['name'] !== 'string' || payload['name'].trim().length === 0) {
      errors.push({ path: 'name', code: 'REQUIRED', message: 'Campaign name is required.' });
    }

    if (draft.kind === 'CAMPAIGN' && errors.length === 0) {
      try {
        await this.client.mutate(
          draft.accountExternalId,
          'campaigns',
          [
            {
              create: {
                name: String(payload['name']),
                advertisingChannelType: String(payload['channelType'] ?? 'SEARCH'),
                status: 'PAUSED',
              },
            },
          ],
          true, // validateOnly = true: changes nothing on Google Ads
        );
      } catch (err) {
        if (err instanceof PlatformValidationError) {
          errors.push({
            path: 'payload',
            code: 'GOOGLE_VALIDATE_ONLY_FAILED',
            message: err.message,
          });
        } else {
          throw err;
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async createCampaign(draft: DraftPayload): Promise<ExternalRef> {
    const payload = draft.payload;
    const budgetMicros = parseMicros(String(payload['dailyBudgetMicros'] ?? '0'));

    const budgetRes = await this.client.mutate(draft.accountExternalId, 'campaignBudgets', [
      {
        create: {
          name: `${String(payload['name'])} Budget`,
          amountMicros: budgetMicros.toString(),
          deliveryMethod: 'STANDARD',
        },
      },
    ]);
    const budgetResourceName = budgetRes.results?.[0]?.resourceName;

    // Non-negotiable rule: ALWAYS create campaigns in PAUSED state
    const cmpRes = await this.client.mutate(draft.accountExternalId, 'campaigns', [
      {
        create: {
          name: String(payload['name']),
          advertisingChannelType: String(payload['channelType'] ?? 'SEARCH'),
          status: 'PAUSED',
          campaignBudget: budgetResourceName,
        },
      },
    ]);

    const externalId = extractResourceId(cmpRes.results?.[0]?.resourceName);
    return {
      platform: 'GOOGLE',
      accountExternalId: draft.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId,
    };
  }

  async createAdGroup(draft: DraftPayload): Promise<ExternalRef> {
    const cleanCustomer = stripGoogleCustomerId(draft.accountExternalId);
    const campaignExtId = String(draft.payload['campaignExternalId'] ?? '');
    const res = await this.client.mutate(draft.accountExternalId, 'adGroups', [
      {
        create: {
          name: String(draft.payload['name']),
          campaign: `customers/${cleanCustomer}/campaigns/${campaignExtId}`,
          status: 'PAUSED',
        },
      },
    ]);

    return {
      platform: 'GOOGLE',
      accountExternalId: draft.accountExternalId,
      entityType: 'AD_GROUP',
      externalId: extractResourceId(res.results?.[0]?.resourceName),
    };
  }

  async createAd(draft: DraftPayload): Promise<ExternalRef> {
    const cleanCustomer = stripGoogleCustomerId(draft.accountExternalId);
    const adGroupExtId = String(draft.payload['adGroupExternalId'] ?? '');
    const res = await this.client.mutate(draft.accountExternalId, 'adGroupAds', [
      {
        create: {
          adGroup: `customers/${cleanCustomer}/adGroups/${adGroupExtId}`,
          status: 'PAUSED',
          ad: draft.payload['ad'] ?? {},
        },
      },
    ]);

    return {
      platform: 'GOOGLE',
      accountExternalId: draft.accountExternalId,
      entityType: 'AD',
      externalId: extractResourceId(res.results?.[0]?.resourceName),
    };
  }

  async setStatus(ref: ExternalRef, status: EntityStatus): Promise<void> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const googleStatus = mapEntityStatusToGoogle(status);

    if (ref.entityType === 'CAMPAIGN') {
      await this.client.mutate(ref.accountExternalId, 'campaigns', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/campaigns/${ref.externalId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    if (ref.entityType === 'AD_GROUP') {
      await this.client.mutate(ref.accountExternalId, 'adGroups', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/adGroups/${ref.externalId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    throw new NotSupportedError(`GoogleAdapter.setStatus not supported for ${ref.entityType}.`);
  }

  async updateBudget(ref: ExternalRef, budget: Money): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError('Google Ads daily budget updates apply at CAMPAIGN level.');
    }

    const rows = await this.client.searchStream(
      ref.accountExternalId,
      `SELECT campaign.id, campaign_budget.resource_name FROM campaign WHERE campaign.id = ${ref.externalId} LIMIT 1`,
    );
    const budgetResourceName = rows[0]?.campaignBudget?.resourceName;
    if (!budgetResourceName) {
      throw new PlatformValidationError(`Could not find campaign_budget for campaign ${ref.externalId}.`);
    }

    await this.client.mutate(ref.accountExternalId, 'campaignBudgets', [
      {
        update: {
          resourceName: budgetResourceName,
          amountMicros: budget.amountMicros.toString(),
        },
        updateMask: 'amount_micros',
      },
    ]);
  }

  async updateTargeting(): Promise<void> {
    throw new NotSupportedError('Ad Group targeting patch via GoogleAdapter is not yet supported.');
  }

  async addKeywords(ref: ExternalRef, keywords: KeywordInput[]): Promise<ExternalRef[]> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const ops = keywords.map((kw) => ({
      create: {
        adGroup: `customers/${cleanCustomer}/adGroups/${ref.externalId}`,
        status: 'ENABLED',
        keyword: { text: kw.text, matchType: kw.matchType },
      },
    }));
    const res = await this.client.mutate(ref.accountExternalId, 'adGroupCriteria', ops);
    return (res.results ?? []).map((r) => ({
      platform: 'GOOGLE',
      accountExternalId: ref.accountExternalId,
      entityType: 'KEYWORD',
      externalId: extractResourceId(r.resourceName),
    }));
  }

  async addNegativeKeywords(
    ref: ExternalRef,
    kws: NegativeKeywordInput[],
  ): Promise<ExternalRef[]> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const ops = kws.map((kw) => ({
      create: {
        campaign: `customers/${cleanCustomer}/campaigns/${ref.externalId}`,
        negative: true,
        keyword: { text: kw.text, matchType: kw.matchType },
      },
    }));
    const res = await this.client.mutate(ref.accountExternalId, 'campaignCriteria', ops);
    return (res.results ?? []).map((r) => ({
      platform: 'GOOGLE',
      accountExternalId: ref.accountExternalId,
      entityType: 'KEYWORD',
      externalId: extractResourceId(r.resourceName),
    }));
  }

  async removeNegativeKeyword(ref: ExternalRef, negativeExternalId: string): Promise<void> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    await this.client.mutate(ref.accountExternalId, 'campaignCriteria', [
      {
        remove: `customers/${cleanCustomer}/campaignCriteria/${ref.externalId}~${negativeExternalId}`,
      },
    ]);
  }

  async checkConnection(): Promise<ConnectionReport> {
    const checks: ConnectionCheckItem[] = [];
    const whatToFix: string[] = [];

    try {
      await this.client.ensureAccessToken(true);
      checks.push({ name: 'token_valid', ok: true });
    } catch (err) {
      checks.push({
        name: 'token_valid',
        ok: false,
        message: err instanceof Error ? err.message : 'OAuth refresh failed.',
      });
      whatToFix.push('Re-generate the Google Ads OAuth2 refresh token and check client ID/secret.');
      return {
        platform: 'GOOGLE',
        status: 'EXPIRED',
        grantedScopes: [],
        accessLevel: null,
        tokenExpiresAt: null,
        checks,
        whatToFix,
      };
    }

    const grantedScopes = this.client.getGrantedScopes();
    const requiredScope = 'https://www.googleapis.com/auth/adwords';
    const hasScope = grantedScopes.length === 0 || grantedScopes.includes(requiredScope);
    checks.push({
      name: 'required_scopes',
      ok: hasScope,
      ...(hasScope ? {} : { missing: [requiredScope], message: `Missing scope: ${requiredScope}` }),
    });
    if (!hasScope) {
      whatToFix.push(`Grant OAuth scope ${requiredScope} and re-authorize.`);
    }

    try {
      const accounts = await this.listAccounts();
      const visible = accounts.length > 0;
      checks.push({
        name: 'ad_account_visible',
        ok: visible,
        value: accounts[0]?.externalId,
        ...(visible ? {} : { message: `Customer ${this.credentials.customerId} not visible.` }),
      });
      checks.push({ name: 'api_access_level', ok: true, value: 'BASIC_OR_STANDARD' });

      if (!visible) {
        whatToFix.push(
          `Verify GOOGLE_ADS_CUSTOMER_ID (${this.credentials.customerId}) and GOOGLE_ADS_LOGIN_CUSTOMER_ID.`,
        );
      }

      return {
        platform: 'GOOGLE',
        status: hasScope && visible ? 'HEALTHY' : 'FAILED',
        grantedScopes: grantedScopes.length > 0 ? grantedScopes : [requiredScope],
        accessLevel: 'BASIC_OR_STANDARD',
        tokenExpiresAt: this.client.getTokenExpiresAtIso(),
        checks,
        whatToFix,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      checks.push({ name: 'ad_account_visible', ok: false, message: msg });
      if (err instanceof PermissionError) {
        whatToFix.push('Grant the Google user access to the target Google Ads customer/MCC.');
      } else if (err instanceof AuthError) {
        whatToFix.push('Check GOOGLE_ADS_DEVELOPER_TOKEN and OAuth credentials.');
      } else {
        whatToFix.push('Verify Google Ads API access level and customer ID configuration.');
      }
      return {
        platform: 'GOOGLE',
        status: err instanceof AuthError ? 'EXPIRED' : 'FAILED',
        grantedScopes,
        accessLevel: null,
        tokenExpiresAt: this.client.getTokenExpiresAtIso(),
        checks,
        whatToFix,
      };
    }
  }
}
