import { createMoney, CreateCustomAudienceRequestSchema } from '@adpilot/shared';
import { GoogleAdapter } from '../src/adapters/google/google.adapter';
import { MetaAdapter, buildMetaTargetingSpec } from '../src/adapters/meta/meta.adapter';
import {
  AuthError,
  NotSupportedError,
  PermissionError,
  PlatformValidationError,
  ValidationError,
} from '../src/common/errors/adpilot.error';
import {
  ApiCallLogEntry,
  PlatformHttpClient,
  PlatformHttpRequest,
  PlatformHttpResponse,
} from '../src/common/resilience/http-client';
import googleFixtures from './fixtures/google-ads.fixtures.json';
import metaFixtures from './fixtures/meta-ads.fixtures.json';

function jsonResp(body: unknown, status = 200, headers: Record<string, string> = {}): PlatformHttpResponse {
  return {
    status,
    headers,
    bodyText: JSON.stringify(body),
  };
}

function parseJsonBody(body?: string | Uint8Array): Record<string, unknown> {
  if (typeof body === 'string' && body.length > 0) {
    return JSON.parse(body) as Record<string, unknown>;
  }
  return {};
}

function googleMutateResponse(body: Record<string, unknown>, campaignId = '902'): PlatformHttpResponse {
  if (body['validateOnly']) return jsonResp({});
  const names: Record<string, string> = {
    campaignBudget: 'campaignBudgets/901',
    campaign: `campaigns/${campaignId}`,
    adGroup: 'adGroups/903',
    adGroupAd: 'adGroupAds/903~904',
    adGroupCriterion: 'adGroupCriteria/903~905',
    campaignCriterion: `campaignCriteria/${campaignId}~906`,
    assetGroup: 'assetGroups/950',
    assetGroupAsset: 'assetGroupAssets/951',
    assetGroupSignal: 'assetGroupSignals/952',
    asset: 'assets/907',
  };
  return jsonResp({
    mutateOperationResponses: (body['mutateOperations'] as Array<Record<string, unknown>>).map((operation) => {
      const type = Object.keys(operation)[0]!.replace(/Operation$/, '');
      return { [`${type}Result`]: { resourceName: `customers/1234567890/${names[type]}` } };
    }),
  });
}

function googleOperations(body: Record<string, unknown> | undefined, type: string) {
  const operations = (body?.['mutateOperations'] ?? []) as Array<Record<string, { create: Record<string, unknown> }>>;
  return operations.flatMap((operation) => {
    const match = operation[`${type}Operation`];
    return match ? [match] : [];
  });
}

describe('Real Adapter Contract Tests against Fixtures (Zero Network)', () => {
  describe('GoogleAdapter (REST v26)', () => {
    const credentials = {
      clientId: 'g-client-id',
      clientSecret: 'g-client-secret',
      refreshToken: 'g-refresh-token',
      developerToken: 'g-dev-token',
      customerId: '123-456-7890',
      loginCustomerId: '999-000-1111',
    };

    it('sends a v26 Shopping feed label only when configured, including legacy drafts', async () => {
      const settings: unknown[] = [];
      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: {
          async request(req) {
            if (req.url.endsWith('/token')) return jsonResp(googleFixtures.oauthToken);
            const body = parseJsonBody(req.body);
            expect(body['validateOnly']).toBe(true);
            settings.push(googleOperations(body, 'campaign')[0]?.create['shoppingSetting']);
            return jsonResp({});
          },
        },
      });
      for (const feed of [{ feedLabel: 'LOCAL_FOOD' }, { salesCountry: 'bd' }, {}]) {
        const report = await adapter.validateDraft({
          accountExternalId: '1234567890', platform: 'GOOGLE', kind: 'CAMPAIGN',
          payload: { name: 'Shopping', channelType: 'SHOPPING', merchantId: '450', dailyBudgetMicros: '5000000', ...feed },
        });
        expect(report.valid).toBe(true);
      }
      const standard = { merchantId: '450', campaignPriority: 0, enableLocal: false };
      expect(settings).toEqual([
        { ...standard, feedLabel: 'LOCAL_FOOD' },
        { ...standard, feedLabel: 'BD' },
        standard,
      ]);
    });

    it('retains and validates a remarketing URL rule before sending the v26 user list', async () => {
      const input = CreateCustomAudienceRequestSchema.parse({
        accountId: 'ab1d2b91-c59b-4164-b83b-5b96d5cd9f9a',
        name: 'Store Visitors',
        kind: 'WEBSITE_REMARKETING',
        retentionDays: 30,
        rule: { ruleType: 'URL_CONTAINS', urlSubstring: ' store.example.com ' },
      });
      const accountExternalId = '1234567890';
      const request = jest.fn(async (req: PlatformHttpRequest) => {
        if (req.url.endsWith('/token')) return jsonResp(googleFixtures.oauthToken);
        expect(req.url).toContain('/userLists:mutate');
        expect(parseJsonBody(req.body)['operations']).toMatchObject([{
          create: { ruleBasedUserList: { flexibleRuleUserList: {
            inclusiveRuleOperator: 'AND',
            inclusiveOperands: [{
              lookbackWindowDays: '30',
              rule: { ruleItemGroups: [{ ruleItems: [{
                name: 'url__', stringRuleItem: { operator: 'CONTAINS', value: 'store.example.com' },
              }] }] },
            }],
          } } },
        }]);
        return jsonResp({ results: [{ resourceName: 'customers/1234567890/userLists/601' }] });
      });
      const adapter = new GoogleAdapter({ credentials, mode: 'LIVE', httpClient: { request } });

      await expect(adapter.createCustomAudience({ ...input, accountExternalId, rule: undefined }))
        .rejects.toBeInstanceOf(ValidationError);
      expect(request).not.toHaveBeenCalled();
      await expect(adapter.createCustomAudience({ ...input, accountExternalId }))
        .resolves.toMatchObject({ externalId: '601', kind: 'WEBSITE_REMARKETING' });
    });

    it('replaces and clears only Google ad schedule criteria, and reads the provider state back', async () => {
      const name = 'customers/1234567890/campaignCriteria/902~71';
      const row = (dayOfWeek: string, startHour: number, endHour: number) => ({
        campaign: { id: '902' },
        campaignCriterion: { resourceName: name, adSchedule: { dayOfWeek, startHour, endHour } },
      });
      let schedules = [row('MONDAY', 9, 17)];
      const writes: unknown[] = [];
      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: {
          async request(req) {
            if (req.url.endsWith('/token')) return jsonResp(googleFixtures.oauthToken);
            const body = parseJsonBody(req.body);
            if (req.url.endsWith('/campaignCriteria:mutate')) {
              const operations = body['operations'] as Array<{ remove?: string; create?: { adSchedule: { dayOfWeek: string; startHour: number; endHour: number } } }>;
              writes.push(operations);
              for (const operation of operations) {
                if (operation.remove) schedules = schedules.filter((s) => s.campaignCriterion.resourceName !== operation.remove);
                if (operation.create) {
                  const w = operation.create.adSchedule;
                  schedules.push(row(w.dayOfWeek, w.startHour, w.endHour));
                }
              }
              return jsonResp({});
            }
            const query = String(body['query']);
            if (query.includes("campaign_criterion.type = 'AD_SCHEDULE'")) return jsonResp([{ results: schedules }]);
            if (query.includes(' FROM campaign')) return jsonResp([{ results: [{ campaign: { id: '902', status: 'PAUSED', name: 'Test' } }] }]);
            return jsonResp([]);
          },
        },
      });
      const ref = { platform: 'GOOGLE', accountExternalId: '1234567890', entityType: 'CAMPAIGN', externalId: '902' } as const;
      const replacement = [{ dayOfWeek: 'TUE', startHour: 10, endHour: 18 }] as const;
      await adapter.updateSchedule(ref, replacement);
      await adapter.updateSchedule(ref, replacement);
      expect(writes).toEqual([[{ remove: name }, {
        create: { campaign: 'customers/1234567890/campaigns/902', adSchedule: {
          dayOfWeek: 'TUESDAY', startHour: 10, endHour: 18, startMinute: 'ZERO', endMinute: 'ZERO',
        } },
      }]]);
      expect((await adapter.listStructure(ref.accountExternalId)).campaigns[0]?.adSchedule).toEqual(replacement);

      await adapter.updateSchedule(ref, []);
      expect(writes).toHaveLength(2);
      expect(writes[1]).toEqual([{ remove: name }]);
      expect((await adapter.listStructure(ref.accountExternalId)).campaigns[0]?.adSchedule).toEqual([]);
    });

    it('normalizes accounts, structure, metrics (BigInt micros), breakdowns, search terms, and auction insights', async () => {
      const apiLogs: ApiCallLogEntry[] = [];
      const capturedRequests: PlatformHttpRequest[] = [];

      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          capturedRequests.push(req);
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          const body = parseJsonBody(req.body);
          const gaql = typeof body['query'] === 'string' ? body['query'] : '';
          if (gaql.includes('FROM customer')) return jsonResp(googleFixtures.customer);
          if (gaql.includes('FROM search_term_view')) return jsonResp(googleFixtures.searchTerms);
          if (gaql.includes('auction_insight_domain')) return jsonResp(googleFixtures.auctionInsights);
          if (gaql.includes('segments.device')) return jsonResp(googleFixtures.deviceBreakdown);
          if (gaql.includes('segments.date')) return jsonResp(googleFixtures.campaignMetrics);
          if (gaql.includes('FROM campaign_criterion')) return jsonResp(googleFixtures.negativeKeywords);
          if (gaql.includes('FROM campaign')) return jsonResp(googleFixtures.campaigns);
          if (gaql.includes('FROM ad_group_ad')) return jsonResp(googleFixtures.ads);
          if (gaql.includes('FROM ad_group')) return jsonResp(googleFixtures.adGroups);
          if (gaql.includes('FROM keyword_view')) return jsonResp(googleFixtures.keywords);
          return jsonResp([]);
        },
      };

      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        apiCallLogger: (e) => {
          apiLogs.push(e);
        },
        retryOptions: { sleep: async () => undefined },
      });

      const accounts = await adapter.listAccounts();
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toMatchObject({
        platform: 'GOOGLE',
        externalId: '1234567890',
        currency: 'USD',
        timezone: 'Asia/Dhaka',
      });

      const structure = await adapter.listStructure('123-456-7890');
      expect(structure.campaigns[0]?.dailyBudgetMicros).toBe(75_000_000n);
      expect(structure.adGroups[0]?.bidAmountMicros).toBe(450_000n);
      expect(structure.creatives[0]?.type).toBe('RSA');
      expect(structure.creatives[0]?.assets).toHaveLength(3);
      expect(structure.keywords[0]?.qualityScore).toBe(9);
      expect(structure.negativeKeywords[0]?.text).toBe('free');

      const metrics = await adapter.fetchMetrics({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
        level: 'CAMPAIGN',
      });
      expect(metrics).toHaveLength(1);
      expect(metrics[0]?.costMicros).toBe(72_500_000n);
      expect(metrics[0]?.conversionValueMicros).toBe(442_250_000n);
      expect(metrics[0]?.conversions).toBe('14.5000');
      expect(metrics[0]?.lostIsBudget).toBe('0.3200');

      const breakdown = await adapter.fetchBreakdown({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
        breakdownType: 'DEVICE',
      });
      expect(breakdown[0]?.breakdownValue).toBe('mobile');
      expect(breakdown[0]?.costMicros).toBe(46_000_000n);

      const terms = await adapter.fetchSearchTerms({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
      });
      expect(terms[0]?.term).toBe('free ad templates');
      expect(terms[0]?.costMicros).toBe(9_600_000n);

      const auction = await adapter.fetchAuctionInsights({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
      });
      expect(auction[0]?.competitorDomain).toBe('competitor-alpha.com');

      // Verify api_call_log recorded calls without leaking secret tokens
      expect(apiLogs.length).toBeGreaterThan(5);
      for (const log of apiLogs) {
        expect(log.endpoint).not.toContain('g-refresh-token');
        expect(log.endpoint).not.toContain('g-client-secret');
      }
    });

    it('sends validateOnly=true in validateDraft and ALWAYS status=PAUSED in createCampaign', async () => {
      const mutatePayloads: Array<{ url: string; body: Record<string, unknown> }> = [];
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          const body = parseJsonBody(req.body);
          mutatePayloads.push({ url: req.url, body });
          if (req.url.includes('googleAds:mutate')) return googleMutateResponse(body, '777');
          if (req.url.includes('campaignBudgets:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaignBudgets/888' }] });
          }
          if (req.url.includes('campaigns:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaigns/777' }] });
          }
          return jsonResp({});
        },
      };

      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        retryOptions: { sleep: async () => undefined },
      });

      const val = await adapter.validateDraft({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: { name: 'Winter Search', dailyBudgetMicros: '25000000' },
      });
      expect(val.valid).toBe(true);
      expect(mutatePayloads[0]?.body['validateOnly']).toBe(true);

      const ref = await adapter.createCampaign({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: { name: 'Winter Search', dailyBudgetMicros: '25000000' },
      });
      expect(ref.externalId).toBe('777');

      const campaignCreateOp = mutatePayloads.find(
        (p) => p.url.includes('googleAds:mutate') && p.body['validateOnly'] === false,
      );
      expect(googleOperations(campaignCreateOp?.body, 'campaign')[0]?.create['status']).toBe('PAUSED');
      expect(campaignCreateOp?.body['mutateOperations']).toEqual(mutatePayloads[0]?.body['mutateOperations']);
      expect(googleOperations(campaignCreateOp?.body, 'campaignBudget')).toHaveLength(1);
    });

    it('blocks sandbox mutations when the provider does not identify the account as a test advertiser', async () => {
      const requests: string[] = [];
      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        requireTestAccount: true,
        httpClient: {
          async request(req) {
            requests.push(req.url);
            if (req.url.includes('oauth2.googleapis.com/token')) return jsonResp(googleFixtures.oauthToken);
            return jsonResp([{ results: [{ customer: { testAccount: false, manager: false } }] }]);
          },
        },
      });
      await expect(adapter.createCampaign({
        accountExternalId: '123-456-7890',
        kind: 'CAMPAIGN',
        platform: 'GOOGLE',
        payload: { name: 'Sandbox draft', dailyBudgetMicros: '10000000' },
      })).rejects.toThrow('must use a test advertiser account');
      expect(requests.some((url) => url.includes('googleAds:searchStream'))).toBe(true);
      expect(requests.some((url) => url.includes(':mutate'))).toBe(false);
    });

    it('retries 429 rate limits and maps 401/403 to AuthError / PermissionError', async () => {
      let rateLimitAttempts = 0;
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          rateLimitAttempts += 1;
          if (rateLimitAttempts === 1) {
            return jsonResp({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota' } }, 429, {
              'retry-after': '0',
            });
          }
          return jsonResp(googleFixtures.customer);
        },
      };

      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        retryOptions: { sleep: async () => undefined },
      });

      const accounts = await adapter.listAccounts();
      expect(accounts).toHaveLength(1);
      expect(rateLimitAttempts).toBe(2);

      const permAdapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: {
          async request(req) {
            if (req.url.includes('oauth2.googleapis.com/token')) {
              return jsonResp(googleFixtures.oauthToken);
            }
            return jsonResp({ error: { status: 'PERMISSION_DENIED', message: 'No access' } }, 403);
          },
        },
      });
      await expect(permAdapter.listAccounts()).rejects.toThrow(PermissionError);

      const authAdapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: {
          async request() {
            return jsonResp({ error: 'invalid_grant' }, 401);
          },
        },
      });
      await expect(authAdapter.listAccounts()).rejects.toThrow(AuthError);
    });

    it('supports nested publishCampaignTree (PAUSED + v26 bidding/networkSettings/EU declaration), PMax AssetGroupAssets & Signals, YouTube video guard, Consent Mode v2, Auction Insights allowlist fallback, Keyword Planner, extensions, and experiments', async () => {
      const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          const body = parseJsonBody(req.body);
          calls.push({ url: req.url, body });

          if (req.url.includes('googleAds:mutate')) return googleMutateResponse(body);
          if (req.url.includes('campaignBudgets:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaignBudgets/901' }] });
          }
          if (req.url.includes('campaigns:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaigns/902' }] });
          }
          if (req.url.includes('assetGroups:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/assetGroups/950' }] });
          }
          if (req.url.includes('assetGroupAssets:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/assetGroupAssets/951' }] });
          }
          if (req.url.includes('assetGroupSignals:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/assetGroupSignals/952' }] });
          }
          if (req.url.includes('adGroups:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/adGroups/903' }] });
          }
          if (req.url.includes('adGroupAds:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/adGroupAds/904' }] });
          }
          if (req.url.includes('adGroupCriteria:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/adGroupCriteria/905' }] });
          }
          if (req.url.includes('campaignCriteria:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaignCriteria/906' }] });
          }
          if (req.url.includes('assets:mutate')) {
            const ops = Array.isArray(body['operations']) ? body['operations'] : [{}];
            return jsonResp({
              results: ops.map((_, idx) => ({
                resourceName: `customers/1234567890/assets/${907 + idx}`,
              })),
            });
          }
          if (req.url.includes('userLists:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/userLists/908' }] });
          }
          if (req.url.includes('offlineUserDataJobs:create')) {
            return jsonResp({ resourceName: 'customers/1234567890/offlineUserDataJobs/909' });
          }
          if (req.url.includes(':generateKeywordIdeas')) {
            return jsonResp({
              results: [
                {
                  text: 'buy running shoes',
                  keywordIdeaMetrics: {
                    avgMonthlySearches: '12100',
                    competition: 'HIGH',
                    lowTopOfPageBidMicros: '410000',
                    highTopOfPageBidMicros: '1250000',
                  },
                },
              ],
            });
          }
          if (req.url.includes('experiments:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/experiments/910' }] });
          }
          if (req.url.includes('googleAds:searchStream') && String(body['query']).includes('auction_insight')) {
            return jsonResp(
              { error: { status: 'PERMISSION_DENIED', message: 'NOT_ENOUGH_RIGHTS for segments.auction_insight_domain' } },
              403,
            );
          }
          return jsonResp({ results: [] });
        },
      };

      const adapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        retryOptions: { sleep: async () => undefined },
      });

      const tree = await adapter.publishCampaignTree({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Nested Search Tree',
          lifetimeBudgetMicros: '300000000',
          startDate: '2026-12-05',
          endDate: '2026-12-31',
          bidding: { strategy: 'MAXIMIZE_CONVERSIONS', targetCpaMicros: '12000000' },
          adSchedule: [{ dayOfWeek: 'MON', startHour: 9, endHour: 21 }],
          adGroups: [
            {
              name: 'Core Terms',
              bidAmountMicros: '500000',
              ads: [
                {
                  type: 'RSA',
                  headlines: ['Fast Shipping', 'Top Rated', 'Shop Today'],
                  descriptions: ['Best deals online.', 'Order with confidence.'],
                  finalUrl: 'https://example.com',
                },
              ],
              keywords: [{ text: 'running shoes', matchType: 'EXACT' }],
              negativeKeywords: [{ text: 'cheap', matchType: 'BROAD' }],
            },
          ],
        },
      });
      expect(tree.campaignExternalId).toBe('902');
      expect(tree.adGroups).toHaveLength(1);
      expect(tree.adGroups[0]?.ads).toHaveLength(1);
      expect(tree.adGroups[0]?.keywords).toHaveLength(1);
      expect(tree.negativeKeywords).toHaveLength(1);

      // Verify Google Ads API v26 URL + required campaign fields (bidding, networkSettings, EU declaration, startDateTime)
      const cmpCreateCall = calls.find((c) => c.url.includes('googleAds:mutate'));
      expect(cmpCreateCall?.url).toContain('https://googleads.googleapis.com/v26/');
      const cmpOps = googleOperations(cmpCreateCall?.body, 'campaign');
      expect(cmpOps[0]?.create['containsEuPoliticalAdvertising']).toBe(
        'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
      );
      expect(cmpOps[0]?.create['maximizeConversions']).toEqual({ targetCpaMicros: '12000000' });
      expect(cmpOps[0]?.create['networkSettings']).toMatchObject({ targetGoogleSearch: true });
      expect(cmpOps[0]?.create['startDateTime']).toBe('2026-12-05 00:00:00');
      expect(cmpOps[0]?.create['endDateTime']).toBe('2026-12-31 23:59:59');

      // Verify Performance Max creates AssetGroup + links AssetGroupAssets + submits AssetGroupSignals
      const pmaxTree = await adapter.publishCampaignTree({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'PMax Holiday',
          channelType: 'PERFORMANCE_MAX',
          dailyBudgetMicros: '45000000',
          brandGuidelinesEnabled: false,
          assetGroups: [
            {
              name: 'Best Sellers Group',
              finalUrl: 'https://example.com/shop',
              businessName: 'AdPilot Store',
              headlines: ['Shop Best Sellers', 'Fast Delivery', 'Official Store'],
              longHeadlines: ['Shop Official Brand Best Sellers Online Today'],
              descriptions: ['Free shipping nationwide.', 'Easy 7-day returns.'],
              marketingImageAssetIds: ['1111'],
              squareMarketingImageAssetIds: ['2222'],
              logoAssetIds: ['3333'],
              audienceSignal: {
                audienceId: '777',
                searchThemes: ['running shoes bd'],
              },
            },
          ],
        },
      });
      expect(pmaxTree.adGroups[0]?.externalId).toBe('950');
      const pmaxCall = calls.filter((c) => c.url.includes('googleAds:mutate'))[1];
      expect(googleOperations(pmaxCall?.body, 'assetGroup')).toHaveLength(1);
      expect(googleOperations(pmaxCall?.body, 'assetGroupAsset').length).toBeGreaterThan(0);
      expect(googleOperations(pmaxCall?.body, 'assetGroupSignal')).toHaveLength(2);
      const assetGroupName = googleOperations(pmaxCall?.body, 'assetGroup')[0]?.create['resourceName'];
      expect(googleOperations(pmaxCall?.body, 'assetGroupAsset').every(
        (op) => op.create['assetGroup'] === assetGroupName,
      )).toBe(true);
      expect(googleOperations(cmpCreateCall?.body, 'adGroup')[0]?.create['status']).toBe('PAUSED');
      expect(googleOperations(cmpCreateCall?.body, 'adGroupAd')[0]?.create['status']).toBe('PAUSED');

      // Google media upload: IMAGE succeeds, raw .mp4 binary without YouTube URL throws NotSupportedError, YouTube URL succeeds
      const media = await adapter.uploadMediaAsset({
        accountExternalId: '123-456-7890',
        kind: 'IMAGE',
        name: 'Banner.png',
        mimeType: 'image/png',
        contentBase64: 'iVBORw0KGgo=',
      });
      expect(media.externalId).toBe('907');

      await expect(
        adapter.uploadMediaAsset({
          accountExternalId: '123-456-7890',
          kind: 'VIDEO',
          name: 'raw-local.mp4',
          mimeType: 'video/mp4',
          contentBase64: 'AAAAIGZ0eXBpc29t',
        }),
      ).rejects.toThrow(NotSupportedError);

      const ytMedia = await adapter.uploadMediaAsset({
        accountExternalId: '123-456-7890',
        kind: 'VIDEO',
        name: 'Promo YT',
        mimeType: 'video/mp4',
        sourceUrl: 'https://youtu.be/dQw4w9WgXcQ',
      });
      expect(ytMedia.kind).toBe('VIDEO');

      const aud = await adapter.createCustomAudience({
        accountExternalId: '123-456-7890',
        name: 'VIP Buyers',
        kind: 'CUSTOM_LIST',
        retentionDays: 180,
      });
      expect(aud.externalId).toBe('908');

      const uploaded = await adapter.uploadAudienceMembers({
        accountExternalId: '123-456-7890',
        audienceExternalId: '908',
        sha256Emails: ['a'.repeat(64)],
        sha256Phones: [],
      });
      expect(uploaded.uploaded).toBe(1);
      const jobCreateCall = calls.find((c) => c.url.includes('offlineUserDataJobs:create'));
      const jobObj = jobCreateCall?.body['job'] as {
        customerMatchUserListMetadata?: { consent?: Record<string, string> };
      };
      expect(jobObj?.customerMatchUserListMetadata?.consent).toEqual({
        adUserData: 'GRANTED',
        adPersonalization: 'GRANTED',
      });

      await expect(
        adapter.createLookalikeAudience({
          accountExternalId: '123-456-7890',
          sourceAudienceExternalId: '908',
          name: 'LAL',
          country: 'BD',
          ratio: 0.01,
        }),
      ).rejects.toThrow(NotSupportedError);

      const convRes = await adapter.sendConversionEvents({
        accountExternalId: '123-456-7890',
        trackerExternalId: '501',
        events: [
          {
            eventId: 'ev-1',
            eventName: 'Purchase',
            eventTimeIso: '2026-11-30T12:00:00.000Z',
            valueMicros: 49_990_000n,
            currency: 'USD',
            gclid: 'gclid_abc',
            sha256Email: 'b'.repeat(64),
          },
        ],
      });
      expect(convRes.received).toBe(1);
      const convCall = calls.find((c) => c.url.includes(':uploadClickConversions'));
      const convList = convCall?.body['conversions'] as Array<{
        conversionValue: number;
        conversionDateTime: string;
        consent: Record<string, string>;
      }>;
      expect(convList[0]?.conversionValue).toBe(49.99);
      // Verify no .000 milliseconds in Google conversionDateTime and Consent Mode v2 present
      expect(convList[0]?.conversionDateTime).toBe('2026-11-30 12:00:00+00:00');
      expect(convList[0]?.consent).toEqual({
        adUserData: 'GRANTED',
        adPersonalization: 'GRANTED',
      });

      // Verify Auction Insights gracefully returns [] when developer token is not allowlisted (403)
      const fallbackInsights = await adapter.fetchAuctionInsights({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
      });
      expect(fallbackInsights).toEqual([]);

      const ideas = await adapter.generateKeywordIdeas({
        accountExternalId: '123-456-7890',
        currency: 'USD',
        seedKeywords: ['running shoes'],
        languageId: '1000',
        geoTargetIds: ['2050'],
      });
      expect(ideas[0]?.avgMonthlySearches).toBe(12100);
      expect(ideas[0]?.lowTopOfPageBidMicros).toBe(410_000n);
      expect(ideas[0]?.highTopOfPageBidMicros).toBe(1_250_000n);

      const exp = await adapter.createExperiment({
        accountExternalId: '123-456-7890',
        name: 'Headline Split',
        controlCampaignExternalId: '100',
        treatmentCampaignExternalId: '101',
        trafficSplitPct: 50,
      });
      expect(exp.externalId).toBe('910');

      // Phase B.1: YouTube VIDEO metrics normalization (video_views + quartile rates)
      const ytAdapter = new GoogleAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: {
          async request(req) {
            if (req.url.includes('oauth2.googleapis.com/token')) {
              return jsonResp(googleFixtures.oauthToken);
            }
            return jsonResp([
              {
                results: [
                  {
                    customer: { currencyCode: 'USD' },
                    campaign: { id: '9777' },
                    segments: { date: '2026-11-29' },
                    metrics: {
                      impressions: '10000',
                      clicks: '180',
                      costMicros: '42000000',
                      conversions: 6,
                      conversionsValue: '240.00',
                      videoTrueviewViews: '3200',
                      videoQuartileP25Rate: 0.45,
                      videoQuartileP50Rate: 0.32,
                      videoQuartileP75Rate: 0.21,
                      videoQuartileP100Rate: 0.14,
                    },
                  },
                ],
              },
            ]);
          },
        },
        retryOptions: { sleep: async () => undefined },
      });
      const ytMetrics = await ytAdapter.fetchMetrics({
        accountExternalId: '123-456-7890',
        from: '2026-11-29',
        to: '2026-11-29',
        level: 'CAMPAIGN',
      });
      expect(ytMetrics[0]?.thruPlays).toBe(3200);
      expect(ytMetrics[0]?.videoViews3s).toBe(4500);
      expect(ytMetrics[0]?.videoP25).toBe(4500);
      expect(ytMetrics[0]?.videoP50).toBe(3200);
      expect(ytMetrics[0]?.videoP75).toBe(2100);
      expect(ytMetrics[0]?.videoP100).toBe(1400);

      // Phase B.2: Standalone DISPLAY campaign validation & responsiveDisplayAd PAUSED publish
      const badDisplay = await adapter.validateDraft({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Bad Display',
          channelType: 'DISPLAY',
          dailyBudgetMicros: '25000000',
          adGroups: [{ name: 'Banner Group', ads: [{ headlines: ['Hi'] }] }],
        },
      });
      expect(badDisplay.valid).toBe(false);
      expect(badDisplay.errors.some((e) => e.code === 'DISPLAY_IMAGES_REQUIRED')).toBe(true);

      const displayTree = await adapter.publishCampaignTree({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Global Brand Display Retargeting',
          channelType: 'DISPLAY',
          dailyBudgetMicros: '30000000',
          adGroups: [
            {
              name: 'Display Banners',
              bidAmountMicros: '400000',
              ads: [
                {
                  name: 'Winter Banner RDA',
                  type: 'RESPONSIVE_DISPLAY',
                  headlines: ['Winter Collection', 'Up to 30% Off'],
                  longHeadline: 'Shop Global Brand Official Winter Collection Today',
                  descriptions: ['Fast nationwide delivery.', 'Authentic warranty included.'],
                  businessName: 'Global Brand',
                  marketingImageAssetIds: ['1111'],
                  squareMarketingImageAssetIds: ['2222'],
                  finalUrl: 'https://www.globalbrand.com.bd/',
                },
              ],
            },
          ],
        },
      });
      expect(displayTree.adGroups).toHaveLength(1);
      const displayAdCreate = calls
        .filter((c) => c.url.includes('adGroupAds:mutate'))
        .pop();
      const displayAdOp = (displayAdCreate?.body['operations'] as Array<{ create: Record<string, unknown> }>)[0];
      expect(displayAdOp?.create['status']).toBe('PAUSED');
      expect((displayAdOp?.create['ad'] as Record<string, unknown>)['responsiveDisplayAd']).toBeDefined();

      // Phase B.3: Live bidding & ad group CPC bid updates
      await adapter.updateCampaignBidding(
        { platform: 'GOOGLE', accountExternalId: '123-456-7890', entityType: 'CAMPAIGN', externalId: '902' },
        { strategy: 'TARGET_ROAS', targetRoas: 4.5 },
      );
      const bidCmpCall = calls.filter((c) => c.url.includes('campaigns:mutate')).pop();
      expect((bidCmpCall?.body['operations'] as Array<{ updateMask: string }>)[0]?.updateMask).toBe(
        'maximize_conversion_value.target_roas',
      );

      await adapter.updateAdGroupBid(
        { platform: 'GOOGLE', accountExternalId: '123-456-7890', entityType: 'AD_GROUP', externalId: '903' },
        createMoney(550_000n, 'USD'),
      );
      const bidAgCall = calls.filter((c) => c.url.includes('adGroups:mutate')).pop();
      expect((bidAgCall?.body['operations'] as Array<{ updateMask: string }>)[0]?.updateMask).toBe(
        'cpc_bid_micros',
      );

      await expect(
        adapter.updateCampaignBidding(
          { platform: 'GOOGLE', accountExternalId: '123-456-7890', entityType: 'CAMPAIGN', externalId: '902' },
          { strategy: 'LOWEST_COST_WITH_BID_CAP' },
        ),
      ).rejects.toThrow(NotSupportedError);
    });
  });

  describe('MetaAdapter (Graph Marketing API)', () => {
    const credentials = {
      appId: 'meta-app-1',
      appSecret: 'meta-secret-1',
      systemUserToken: 'EAA_FAKE_SYSTEM_USER_TOKEN',
      adAccountId: 'act_9876543210',
    };

    it('normalizes structure, minor-unit budgets, async insights polling, decimal spend -> BigInt micros, and video funnel', async () => {
      let pollCount = 0;
      let reportReads = 0;
      let lastInsightsBody: Record<string, unknown> = {};
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.method === 'POST' && req.url.includes('/insights')) {
            lastInsightsBody = parseJsonBody(req.body);
            return jsonResp({ report_run_id: 'run_555' });
          }
          if (req.url.includes('/run_555/insights')) {
            expect(pollCount).toBeGreaterThanOrEqual(2);
            reportReads += 1;
            if (reportReads === 1) {
              return jsonResp({ error: { code: 2637, message: 'The adreport job is not completed yet' } }, 400);
            }
            const isPlacement = Boolean(lastInsightsBody['breakdowns']);
            return jsonResp(
              isPlacement
                ? metaFixtures.placementBreakdownRows
                : metaFixtures.insightsReportRows,
            );
          }
          if (req.url.includes('/run_555')) {
            expect(new URL(req.url).searchParams.get('fields')).toBe('async_status,async_percent_completion');
            pollCount += 1;
            return jsonResp({
              id: 'run_555',
              async_status: 'Job Completed',
              async_percent_completion: pollCount === 1 ? 95 : 100,
            });
          }
          if (req.url.includes('/campaigns')) return jsonResp(metaFixtures.campaigns);
          if (req.url.includes('/adsets')) return jsonResp(metaFixtures.adSets);
          if (req.url.includes('/ads')) return jsonResp(metaFixtures.ads);
          return jsonResp(metaFixtures.account);
        },
      };

      const adapter = new MetaAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        pollSleep: async () => undefined,
        retryOptions: { sleep: async () => undefined },
      });

      const structure = await adapter.listStructure('act_9876543210');
      expect(structure.account.currency).toBe('USD');
      // 9500 minor units (cents) = $95.00 = 95_000_000n micros
      expect(structure.campaigns[0]?.dailyBudgetMicros).toBe(95_000_000n);
      expect(structure.adGroups[0]?.dailyBudgetMicros).toBe(45_000_000n);
      expect(structure.adGroups[0]?.learningStatus).toBe('ACTIVE');
      expect(structure.creatives[0]?.type).toBe('VIDEO');
      expect(structure.ads[0]?.qualityRanking).toBeNull();

      const metrics = await adapter.fetchMetrics({
        accountExternalId: 'act_9876543210',
        from: '2026-11-28',
        to: '2026-11-28',
        level: 'AD',
      });
      expect(pollCount).toBe(2); // Both status and completion percentage must be ready.
      expect(reportReads).toBe(2); // A 2637 retry fetches the same report without resubmitting it.
      expect(metrics).toHaveLength(1);
      // "42.75" -> 42_750_000n micros (zero float!)
      expect(metrics[0]?.costMicros).toBe(42_750_000n);
      expect(metrics[0]?.conversions).toBe('6.0000');
      expect(metrics[0]?.conversionValueMicros).toBe(234_500_000n);
      expect(metrics[0]?.reach).toBe(4100);
      expect(metrics[0]?.videoViews3s).toBe(7400);
      expect(metrics[0]?.thruPlays).toBe(2800);
      expect(metrics[0]?.videoP100).toBe(1200);

      const quality = await adapter.fetchQuality({ accountExternalId: 'act_9876543210' });
      expect(quality[0]?.qualityRanking).toBe('BELOW_AVERAGE_20');

      // Google-only features throw NotSupportedError
      await expect(adapter.fetchSearchTerms()).rejects.toThrow(NotSupportedError);
      await expect(adapter.fetchAuctionInsights()).rejects.toThrow(NotSupportedError);
    });

    it('preserves Meta publish diagnostics and never retries a campaign create', async () => {
      const request = jest.fn(async () => jsonResp({
        error: {
          message: 'An unknown error has occurred.',
          code: 1,
          error_subcode: 1443051,
          error_user_title: 'Campaign publish failed',
          error_user_msg: `Review the ad account settings. ${credentials.systemUserToken}`,
          fbtrace_id: 'MetaTrace123',
        },
      }, 500));
      const adapter = new MetaAdapter({ credentials, mode: 'SANDBOX', httpClient: { request } });

      await expect(adapter.publishCampaignTree({
        platform: 'META',
        accountExternalId: credentials.adAccountId,
        kind: 'CAMPAIGN',
        payload: { name: 'Paused campaign', objective: 'OUTCOME_TRAFFIC', currency: 'USD' },
      })).rejects.toMatchObject({
        httpStatus: 502,
        message: 'Meta upstream transient error (code 1): An unknown error has occurred. — Campaign publish failed — Review the ad account settings. [redacted]',
        details: { metaErrorCode: 1, metaSubcode: 1443051, metaTraceId: 'MetaTrace123' },
      });
      expect(request).toHaveBeenCalledTimes(1);
    });

    it('publishes an uploaded Meta image using its hash when the asset also has a URL', async () => {
      const request = jest.fn(async (req: PlatformHttpRequest) => {
        expect(parseJsonBody(req.body)['object_story_spec']).toEqual({
          page_id: '12345',
          link_data: {
            link: 'https://example.com/',
            message: '',
            name: 'Sandbox image',
            image_hash: 'uploaded_image_hash',
          },
        });
        return jsonResp({ id: 'meta_creative_id' });
      });
      const adapter = new MetaAdapter({ credentials, mode: 'SANDBOX', httpClient: { request } });
      await expect(adapter.publishCreative({
        accountExternalId: credentials.adAccountId,
        type: 'IMAGE',
        name: 'Sandbox image',
        headline: null,
        body: null,
        callToAction: null,
        landingUrl: 'https://example.com/',
        mediaExternalId: 'uploaded_image_hash',
        mediaUrl: 'https://example.com/banner.png',
        pageId: '12345',
      })).resolves.toMatchObject({ externalId: 'meta_creative_id' });
      expect(request).toHaveBeenCalledTimes(1);
    });

    it('rejects invalid Special Ad Category targeting before contacting Meta and declares the audience countries', async () => {
      const request = jest.fn(async (req: PlatformHttpRequest) => {
        const path = new URL(req.url).pathname;
        return jsonResp({ id: path.endsWith('/campaigns') ? 'campaign_1' : 'ad_set_1' });
      });
      const adapter = new MetaAdapter({ credentials, mode: 'SANDBOX', httpClient: { request } });
      const draft = {
        platform: 'META',
        accountExternalId: credentials.adAccountId,
        kind: 'CAMPAIGN',
        payload: {
          name: 'Employment campaign',
          objective: 'OUTCOME_SALES',
          currency: 'BDT',
          dailyBudgetMicros: '200000000',
          specialAdCategories: ['EMPLOYMENT'],
          adSets: [{ name: 'Employment ad set', pixelId: '12345', audience: { geo: ['BD'], ageMin: 20, ageMax: 45 } }],
        },
      } as const;

      const validation = await adapter.validateDraft(draft);
      expect(validation.valid).toBe(false);
      expect(validation.errors.map((issue) => issue.code)).toEqual(['META_SPECIAL_AD_CATEGORY_AGE']);
      await expect(adapter.publishCampaignTree(draft)).rejects.toBeInstanceOf(PlatformValidationError);
      expect(request).not.toHaveBeenCalled();

      const corrected = {
        ...draft,
        payload: {
          ...draft.payload,
          adSets: [{ ...draft.payload.adSets[0], audience: { geo: ['BD'], ageMin: 18, ageMax: 65 } }],
        },
      };
      const mismatched = await adapter.validateDraft({
        ...corrected,
        payload: { ...corrected.payload, specialAdCategoryCountries: ['US'] },
      });
      expect(mismatched.errors.map((issue) => issue.code)).toEqual(['META_SPECIAL_AD_CATEGORY_COUNTRY_MISMATCH']);
      expect(request).not.toHaveBeenCalled();

      expect((await adapter.validateDraft(corrected)).valid).toBe(true);
      await adapter.publishCampaignTree(corrected);
      expect(request.mock.calls.map(([req]) => parseJsonBody(req.body))).toEqual([
        expect.objectContaining({ special_ad_category_country: ['BD'], status: 'PAUSED', execution_options: ['validate_only'] }),
        expect.objectContaining({ special_ad_category_country: ['BD'], status: 'PAUSED' }),
        expect.objectContaining({ status: 'PAUSED', targeting: {
          geo_locations: { countries: ['BD'] }, age_min: 18, age_max: 65,
          targeting_automation: { advantage_audience: 0 },
        } }),
      ]);
    });

    it('requires a promoted object for offsite conversions before publishing a campaign or standalone ad set', async () => {
      const request = jest.fn(async (req: PlatformHttpRequest) => jsonResp({
        id: new URL(req.url).pathname.endsWith('/campaigns') ? 'campaign_1' : 'ad_set_1',
      }));
      const adapter = new MetaAdapter({ credentials, mode: 'SANDBOX', httpClient: { request } });
      const set = { name: 'Sales ad set', optimizationGoal: 'OFFSITE_CONVERSIONS', pixelId: '  ' };
      const campaign = {
        accountExternalId: credentials.adAccountId,
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: { name: 'Sales', objective: 'OUTCOME_SALES', adSets: [set] },
      } as const;
      const standalone = {
        accountExternalId: credentials.adAccountId,
        platform: 'META',
        kind: 'AD_GROUP',
        payload: { ...set, campaignExternalId: 'campaign_1' },
      } as const;

      expect((await adapter.validateDraft(campaign)).errors).toMatchObject([
        { code: 'META_PROMOTED_OBJECT_REQUIRED', path: 'adSets[0].pixelId' },
      ]);
      expect((await adapter.validateDraft(standalone)).errors).toMatchObject([
        { code: 'META_PROMOTED_OBJECT_REQUIRED', path: 'pixelId' },
      ]);
      await expect(adapter.publishCampaignTree(campaign)).rejects.toBeInstanceOf(PlatformValidationError);
      await expect(adapter.createAdGroup(standalone)).rejects.toBeInstanceOf(PlatformValidationError);
      expect(request).not.toHaveBeenCalled();

      await adapter.createAdGroup({
        ...standalone,
        payload: { ...standalone.payload, pixelId: '12345', conversionEvent: 'PURCHASE' },
      });
      await adapter.createAdGroup({
        ...standalone,
        payload: {
          ...standalone.payload,
          productSetId: '45678',
          audience: { geo: ['BD'], targeting_automation: { advantage_audience: 1 } },
        },
      });
      expect(request.mock.calls.map(([req]) => parseJsonBody(req.body))).toEqual([
        expect.objectContaining({ status: 'PAUSED', promoted_object: { pixel_id: '12345', custom_event_type: 'PURCHASE' },
          targeting: expect.objectContaining({ targeting_automation: { advantage_audience: 0 } }) }),
        expect.objectContaining({ status: 'PAUSED', promoted_object: { product_set_id: '45678' },
          targeting: expect.objectContaining({ targeting_automation: { advantage_audience: 1 } }) }),
      ]);
    });

    it('ALWAYS creates Meta campaigns PAUSED with minor-unit budgets and reports missing scopes in checkConnection', async () => {
      const apiLogs: ApiCallLogEntry[] = [];
      const sentBodies: Array<Record<string, unknown>> = [];
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('/me/permissions')) {
            return jsonResp({ data: [] });
          }
          if (req.method === 'POST' && req.url.includes('/campaigns')) {
            expect(new URL(req.url).searchParams.get('appsecret_proof')).toMatch(/^[a-f0-9]{64}$/);
            sentBodies.push(parseJsonBody(req.body));
            return jsonResp({ id: 'meta_new_999' });
          }
          if (req.method === 'POST' && req.url.includes('/meta_new_999')) {
            sentBodies.push(parseJsonBody(req.body));
            return jsonResp({ success: true });
          }
          return jsonResp({ error: { code: 200, message: 'No access to act_9876543210' } }, 403);
        },
      };

      const adapter = new MetaAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        includeAppSecretProof: true,
        apiCallLogger: (entry) => { apiLogs.push(entry); },
      });

      const ref = await adapter.createCampaign({
        accountExternalId: 'act_9876543210',
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Winter Meta Campaign',
          objective: 'OUTCOME_SALES',
          dailyBudgetMicros: '30000000',
        },
      });
      expect(ref.externalId).toBe('meta_new_999');
      expect(sentBodies[0]?.['status']).toBe('PAUSED');
      expect(sentBodies[0]?.['daily_budget']).toBe('3000'); // $30.00 = 3000 cents

      await adapter.updateBudget(ref, createMoney(36_000_000n, 'USD'));
      expect(sentBodies[1]?.['daily_budget']).toBe('3600');

      const report = await adapter.checkConnection();
      expect(report.status).toBe('FAILED');
      const scopeCheck = report.checks.find((c) => c.name === 'required_scopes');
      expect(scopeCheck?.ok).toBe(false);
      expect(scopeCheck?.missing).toContain('ads_read');
      expect(report.whatToFix.some((msg) => msg.includes('ads_read'))).toBe(true);
      expect(apiLogs[0]?.endpoint).toContain('appsecret_proof=%5BREDACTED%5D');
    });

    it('handles 0-decimal (JPY), 2-decimal (BDT), and 3-decimal (KWD) Meta minor-unit budgets accurately', async () => {
      const sentBodies: Array<Record<string, unknown>> = [];
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.method === 'POST') {
            sentBodies.push(parseJsonBody(req.body));
            return jsonResp({ success: true });
          }
          if (req.url.includes('/campaigns')) {
            return jsonResp({
              data: [
                {
                  id: 'meta_jpy_cmp_1',
                  name: 'Japan Brand',
                  objective: 'OUTCOME_SALES',
                  status: 'PAUSED',
                  daily_budget: '5000', // 5000 JPY = 5_000_000_000n micros
                },
              ],
            });
          }
          if (req.url.includes('/adsets')) return jsonResp({ data: [] });
          if (req.url.includes('/ads')) return jsonResp({ data: [] });
          return jsonResp({
            id: 'act_9876543210',
            name: 'JP Store',
            currency: 'JPY',
            timezone_name: 'Asia/Tokyo',
            account_status: 1,
          });
        },
      };

      const adapter = new MetaAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
      });

      const structure = await adapter.listStructure('act_9876543210');
      expect(structure.account.currency).toBe('JPY');
      expect(structure.campaigns[0]?.dailyBudgetMicros).toBe(5_000_000_000n);

      const ref = {
        platform: 'META' as const,
        accountExternalId: 'act_9876543210',
        entityType: 'CAMPAIGN' as const,
        externalId: 'meta_jpy_cmp_1',
      };
      await adapter.updateBudget(ref, createMoney(5_000_000_000n, 'JPY'));
      await adapter.updateBudget(ref, createMoney(12_000_000_000n, 'BDT'));
      await adapter.updateBudget(ref, createMoney(5_000_000n, 'KWD'));

      expect(sentBodies[0]?.['daily_budget']).toBe('5000'); // JPY 0-decimal
      expect(sentBodies[1]?.['daily_budget']).toBe('1200000'); // BDT 2-decimal (12000.00 -> 1200000 paisa)
      expect(sentBodies[2]?.['daily_budget']).toBe('5000'); // KWD 3-decimal (5.000 -> 5000 fils)
    });

    it('supports Meta v26.0 nested publishCampaignTree (PAUSED, CBO/ABO, bid_strategy, dayparting end_time, EU DSA), graph-video multipart upload, CAROUSEL & DPA creatives, Custom/Lookalike Audiences, CAPI web match params, /search, Instant Lead Forms, Catalogs, and Split Tests', async () => {
      const sentCalls: Array<{
        method: string;
        url: string;
        headers?: Record<string, string>;
        body?: Record<string, unknown>;
        rawBody?: string | Uint8Array;
      }> = [];
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          const parsedBody =
            typeof req.body === 'string' && req.body.length > 0
              ? (JSON.parse(req.body) as Record<string, unknown>)
              : undefined;
          sentCalls.push({
            method: req.method,
            url: req.url,
            headers: req.headers,
            body: parsedBody,
            rawBody: req.body,
          });

          if (req.method === 'POST' && req.url.includes('/campaigns')) return jsonResp({ id: 'm_cmp_1' });
          if (req.method === 'POST' && req.url.includes('/adsets')) return jsonResp({ id: 'm_set_1' });
          if (req.method === 'POST' && req.url.includes('/adcreatives')) return jsonResp({ id: 'm_cr_1' });
          if (req.method === 'POST' && req.url.includes('/ads')) return jsonResp({ id: 'm_ad_1' });
          if (req.method === 'POST' && req.url.includes('/adimages')) {
            return jsonResp({ images: { 'hero.png': { hash: 'img_hash_99', url: 'https://fb.cdn/hero.png' } } });
          }
          if (req.method === 'POST' && req.url.includes('/advideos')) {
            return jsonResp({ id: 'm_vid_777', picture: 'https://fb.cdn/thumb.jpg' });
          }
          if (req.method === 'POST' && req.url.includes('/customaudiences')) {
            return jsonResp({ id: 'm_aud_1' });
          }
          if (req.method === 'POST' && req.url.includes('/users')) {
            return jsonResp({ audience_id: 'm_aud_1', num_received: 2 });
          }
          if (req.method === 'POST' && req.url.includes('/events')) {
            return jsonResp({ events_received: 1 });
          }
          if (req.method === 'GET' && req.url.includes('/search')) {
            return jsonResp({
              data: [
                {
                  id: '6003139266461',
                  name: 'Sneakers',
                  audience_size_lower_bound: 150000,
                  audience_size_upper_bound: 300000,
                  path: ['Interests', 'Shopping', 'Sneakers'],
                },
              ],
            });
          }
          if (req.method === 'POST' && req.url.includes('/leadgen_forms')) {
            return jsonResp({ id: 'm_form_1' });
          }
          if (req.method === 'GET' && req.url.includes('/m_form_1/leads')) {
            return jsonResp({
              data: [
                {
                  id: 'm_lead_1',
                  created_time: '2026-11-30T08:00:00+0000',
                  field_data: [{ name: 'email', values: ['lead@example.com'] }],
                },
              ],
            });
          }
          if (req.method === 'GET' && req.url.includes('fields=business')) {
            return jsonResp({ business: { id: 'biz_1' } });
          }
          if (req.method === 'GET' && req.url.includes('/owned_product_catalogs')) {
            return jsonResp({
              data: [{ id: 'cat_1', name: 'Main Store Catalog', product_count: 420 }],
            });
          }
          if (req.method === 'GET' && req.url.includes('/client_product_catalogs')) {
            return jsonResp({ data: [] });
          }
          if (req.method === 'POST' && new URL(req.url).pathname === '/v26.0/biz_1/ad_studies') {
            return jsonResp({ id: 'study_1' });
          }
          return jsonResp({});
        },
      };

      const adapter = new MetaAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
      });

      // Validate that adSchedule without endDate fails Meta validation
      const invalidSched = await adapter.validateDraft({
        accountExternalId: 'act_9876543210',
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Invalid Schedule Campaign',
          objective: 'OUTCOME_SALES',
          dailyBudgetMicros: '25000000',
          adSets: [
            {
              name: 'Dayparted Set',
              pixelId: '12345',
              adSchedule: [{ dayOfWeek: 'MON', startHour: 9, endHour: 17 }],
            },
          ],
        },
      });
      expect(invalidSched.valid).toBe(false);
      expect(invalidSched.errors[0]?.code).toBe('META_SCHEDULE_REQUIRES_LIFETIME_AND_END_TIME');

      const tree = await adapter.publishCampaignTree({
        accountExternalId: 'act_9876543210',
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Advantage+ Eid Drop',
          objective: 'OUTCOME_SALES',
          lifetimeBudgetMicros: '250000000',
          endDate: '2026-12-31',
          advantagePlusShopping: true,
          existingCustomerBudgetPct: 25,
          adSets: [
            {
              name: 'Broad EU & BD',
              pixelId: '12345',
              lifetimeBudgetMicros: '250000000', // Should be omitted on AdSet because Campaign CBO is set!
              adSchedule: [{ dayOfWeek: 'FRI', startHour: 10, endHour: 22 }],
              dsaBeneficiary: 'Global Brand Ltd',
              dsaPayor: 'Global Brand Ltd',
              ads: [
                {
                  name: 'Hero Image Ad',
                  creative: {
                    type: 'IMAGE',
                    headline: 'Shop Eid Collection',
                    primaryText: 'Limited edition styles.',
                    linkUrl: 'https://example.com/eid',
                    callToAction: 'SHOP_NOW',
                    mediaRef: 'img_hash_99',
                    pageId: '112233',
                  },
                },
              ],
            },
          ],
        },
      });

      expect(tree.campaignExternalId).toBe('m_cmp_1');
      expect(tree.adGroups[0]?.externalId).toBe('m_set_1');
      expect(tree.adGroups[0]?.ads[0]?.externalId).toBe('m_ad_1');
      expect(tree.adGroups[0]?.ads[0]?.creative?.externalId).toBe('m_cr_1');

      const cmpCall = sentCalls.find((c) => c.url.includes('/campaigns'));
      expect(cmpCall?.url).toContain('https://graph.facebook.com/v26.0/');
      expect(cmpCall?.body?.['status']).toBe('PAUSED');
      expect(cmpCall?.body?.['lifetime_budget']).toBe('25000'); // $250.00 = 25000 cents
      expect(cmpCall?.body?.['is_adset_budget_sharing_enabled']).toBeUndefined();
      expect(cmpCall?.body?.['smart_promotion_type']).toBeUndefined();

      const setBody = sentCalls.find((c) => c.url.includes('/adsets'))?.body;
      expect(setBody?.['status']).toBe('PAUSED');
      expect(cmpCall?.body?.['bid_strategy']).toBe('LOWEST_COST_WITHOUT_CAP');
      expect(setBody?.['bid_strategy']).toBeUndefined();
      expect(setBody?.['lifetime_budget']).toBeUndefined(); // CBO active -> omitted on Ad Set!
      expect(setBody?.['end_time']).toBe('2026-12-31T23:59:59+0000');
      expect(setBody?.['dsa_beneficiary']).toBe('Global Brand Ltd');
      expect(setBody?.['dsa_payor']).toBe('Global Brand Ltd');
      expect(Array.isArray(setBody?.['adset_schedule'])).toBe(true);

      const adBody = sentCalls.find((c) => c.url.endsWith('/ads'))?.body;
      expect(adBody?.['status']).toBe('PAUSED');

      // Raw binary .mp4 video upload uses graph-video.facebook.com + multipart/form-data
      const binVid = await adapter.uploadMediaAsset({
        accountExternalId: 'act_9876543210',
        kind: 'VIDEO',
        name: 'hook-v1.mp4',
        mimeType: 'video/mp4',
        contentBase64: Buffer.from('FAKE_MP4_BINARY').toString('base64'),
      });
      expect(binVid.externalId).toBe('m_vid_777');
      const vidUploadCall = sentCalls.find((c) => c.url.includes('/advideos'));
      expect(vidUploadCall?.url).toBe('https://graph-video.facebook.com/v26.0/act_9876543210/advideos');
      expect(vidUploadCall?.headers?.['content-type']).toContain('multipart/form-data; boundary=');
      expect(vidUploadCall?.rawBody).toBeInstanceOf(Uint8Array);

      // Multi-card CAROUSEL and DYNAMIC_CATALOG (DPA) creatives
      await adapter.publishCreative({
        accountExternalId: 'act_9876543210',
        type: 'CAROUSEL',
        name: 'Carousel v1',
        landingUrl: 'https://example.com',
        pageId: '112233',
        assets: [
          { name: 'Card 1', link: 'https://example.com/1', imageHash: 'hash_1' },
          { name: 'Card 2', link: 'https://example.com/2', videoId: 'm_vid_777' },
        ],
      });
      const carouselCall = sentCalls
        .filter((c) => c.url.includes('/adcreatives'))
        .find((c) => c.body?.['name'] === 'Carousel v1');
      const carouselLinkData = (
        carouselCall?.body?.['object_story_spec'] as { link_data?: { child_attachments?: unknown[] } }
      )?.link_data;
      expect(carouselLinkData?.child_attachments).toHaveLength(2);

      await adapter.publishCreative({
        accountExternalId: 'act_9876543210',
        type: 'DYNAMIC_CATALOG',
        name: 'DPA Dynamic v1',
        pageId: '112233',
        productSetId: 'pset_555',
        landingUrl: 'https://example.com/shop',
      });
      const dpaCall = sentCalls
        .filter((c) => c.url.includes('/adcreatives'))
        .find((c) => c.body?.['name'] === 'DPA Dynamic v1');
      expect(dpaCall?.body?.['product_set_id']).toBe('pset_555');
      expect(
        (dpaCall?.body?.['object_story_spec'] as Record<string, unknown>)?.['template_data'],
      ).toBeDefined();

      const img = await adapter.uploadMediaAsset({
        accountExternalId: 'act_9876543210',
        kind: 'IMAGE',
        name: 'hero.png',
        mimeType: 'image/png',
        contentBase64: 'iVBORw0KGgo=',
      });
      expect(img.externalId).toBe('img_hash_99');

      await adapter.uploadAudienceMembers({
        accountExternalId: 'act_9876543210',
        audienceExternalId: 'm_aud_1',
        sha256Emails: ['c'.repeat(64)],
        sha256Phones: ['d'.repeat(64)],
      });
      const usersCall = sentCalls.find((c) => c.url.includes('/m_aud_1/users'))?.body;
      expect(usersCall?.['payload']).toEqual({
        schema: ['EMAIL', 'PHONE'],
        data: [['c'.repeat(64), 'd'.repeat(64)]],
      });

      const lal = await adapter.createLookalikeAudience({
        accountExternalId: 'act_9876543210',
        sourceAudienceExternalId: 'm_aud_1',
        name: '1% BD Buyers',
        country: 'bd',
        ratio: 0.01,
      });
      expect(lal.kind).toBe('LOOKALIKE');

      const capi = await adapter.sendConversionEvents({
        accountExternalId: 'act_9876543210',
        trackerExternalId: 'px_123',
        events: [
          {
            eventId: 'ord_77',
            eventName: 'Purchase',
            eventTimeIso: '2026-11-30T10:00:00Z',
            valueMicros: 120_500_000n,
            currency: 'USD',
            sha256Email: 'e'.repeat(64),
            fbp: 'fb.1.1700000000.123456',
            clientIpAddress: '203.0.113.42',
            clientUserAgent: 'Mozilla/5.0',
          },
        ],
      });
      expect(capi.received).toBe(1);
      const capiCall = sentCalls.find((c) => c.url.includes('/px_123/events'))?.body;
      const capiData = capiCall?.['data'] as Array<{
        event_id: string;
        user_data: Record<string, unknown>;
        custom_data: { value: number };
      }>;
      expect(capiData[0]?.event_id).toBe('ord_77');
      expect(capiData[0]?.custom_data.value).toBe(120.5);
      expect(capiData[0]?.user_data['client_ip_address']).toBe('203.0.113.42');
      expect(capiData[0]?.user_data['client_user_agent']).toBe('Mozilla/5.0');
      expect(capiData[0]?.user_data['fbp']).toBe('fb.1.1700000000.123456');

      const interests = await adapter.searchTargetingOptions({
        accountExternalId: 'act_9876543210',
        query: 'sneaker',
        type: 'INTEREST',
      });
      expect(interests[0]?.name).toBe('Sneakers');

      await expect(adapter.generateKeywordIdeas()).rejects.toThrow(NotSupportedError);

      const formRef = await adapter.createExtension({
        accountExternalId: 'act_9876543210',
        kind: 'META_INSTANT_FORM',
        name: 'VIP Callback Form',
        spec: { pageId: '112233', privacyPolicyUrl: 'https://example.com/privacy' },
      });
      expect(formRef.externalId).toBe('m_form_1');

      const leads = await adapter.fetchLeads('act_9876543210', 'm_form_1');
      expect(leads).toHaveLength(1);

      const catalogs = await adapter.listProductCatalogs('act_9876543210');
      expect(catalogs[0]?.itemCount).toBe(420);

      const study = await adapter.createExperiment({
        accountExternalId: 'act_9876543210',
        name: 'Reels vs Feed Split',
        controlCampaignExternalId: 'c1',
        treatmentCampaignExternalId: 'c2',
        trafficSplitPct: 50,
      });
      expect(study.externalId).toBe('study_1');
      expect(study.accountExternalId).toBe('act_9876543210');
      expect(sentCalls.at(-2)?.url).toContain('/act_9876543210?fields=business');
      expect(sentCalls.at(-1)?.body?.['cells']).toEqual([
        { name: 'Control', treatment_percentage: 50, campaigns: ['c1'] },
        { name: 'Treatment', treatment_percentage: 50, campaigns: ['c2'] },
      ]);

      // Phase B.3: Meta campaign bidding & ad set bid_amount updates
      await adapter.updateCampaignBidding(
        { platform: 'META', accountExternalId: 'act_9876543210', entityType: 'CAMPAIGN', externalId: 'm_cmp_1' },
        { strategy: 'COST_CAP' },
      );
      const metaBidCmpCall = sentCalls.filter((c) => c.url.includes('/m_cmp_1')).pop();
      expect(metaBidCmpCall?.body?.['bid_strategy']).toBe('COST_CAP');

      await adapter.updateAdGroupBid(
        { platform: 'META', accountExternalId: 'act_9876543210', entityType: 'AD_GROUP', externalId: 'm_set_1' },
        createMoney(1_500_000n, 'USD'),
        'COST_CAP',
      );
      const metaBidSetCall = sentCalls.filter((c) => c.url.includes('/m_set_1')).pop();
      expect(metaBidSetCall?.body?.['bid_amount']).toBe('150');
      expect(metaBidSetCall?.body?.['bid_strategy']).toBe('COST_CAP');

      await expect(
        adapter.updateCampaignBidding(
          { platform: 'META', accountExternalId: 'act_9876543210', entityType: 'CAMPAIGN', externalId: 'm_cmp_1' },
          { strategy: 'MANUAL_CPC' },
        ),
      ).rejects.toThrow(NotSupportedError);
    });

    it('normalizes Google COUNTRY/REGION geographic_view breakdowns (aggregating duplicate keys) and Meta DAY_OF_WEEK/HOUR_X_DAY breakdowns', async () => {
      const gAdapter = new GoogleAdapter({
        credentials: {
          clientId: 'g-cid',
          clientSecret: 'g-csec',
          refreshToken: 'g-rtok',
          developerToken: 'g-dev',
          customerId: '123-456-7890',
        },
        mode: 'SANDBOX',
        httpClient: {
          async request(req) {
            if (req.url.includes('oauth2.googleapis.com/token')) {
              return jsonResp(googleFixtures.oauthToken);
            }
            const gaql = String(parseJsonBody(req.body)['query'] ?? '');
            if (gaql.includes('country_criterion_id')) {
              expect(gaql).toContain("geographic_view.location_type = 'AREA_OF_INTEREST'");
              return jsonResp([
                {
                  results: [
                    {
                      campaign: { id: '9001' },
                      geographicView: { countryCriterionId: '2050', locationType: 'AREA_OF_INTEREST' },
                      segments: { date: '2026-11-28' },
                      metrics: { impressions: '500', clicks: '25', costMicros: '5000000', conversions: 1, conversionsValue: '20' },
                    },
                    {
                      campaign: { id: '9001' },
                      geographicView: { countryCriterionId: '2050', locationType: 'AREA_OF_INTEREST' },
                      segments: { date: '2026-11-28' },
                      metrics: { impressions: '300', clicks: '15', costMicros: '3000000', conversions: 1, conversionsValue: '10' },
                    },
                  ],
                },
              ]);
            }
            return jsonResp([
              {
                results: [
                  {
                    campaign: { id: '9001' },
                    segments: { date: '2026-11-28', geoTargetRegion: 'geoTargetConstants/20079' },
                    metrics: { impressions: '400', clicks: '20', costMicros: '4000000', conversions: 1, conversionsValue: '25' },
                  },
                ],
              },
            ]);
          },
        },
        retryOptions: { sleep: async () => undefined },
      });

      const countries = await gAdapter.fetchBreakdown({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
        breakdownType: 'COUNTRY',
      });
      expect(countries).toHaveLength(1);
      expect(countries[0]?.breakdownValue).toBe('BD');
      expect(countries[0]?.impressions).toBe(800);
      expect(countries[0]?.costMicros).toBe(8_000_000n);
      expect(countries[0]?.conversions).toBe('2.0000');

      const regions = await gAdapter.fetchBreakdown({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
        breakdownType: 'REGION',
      });
      expect(regions[0]?.breakdownValue).toBe('20079');

      await expect(
        gAdapter.fetchBreakdown({
          accountExternalId: '123-456-7890',
          from: '2026-11-28',
          to: '2026-11-28',
          breakdownType: 'PLACEMENT',
        }),
      ).rejects.toThrow(NotSupportedError);

      const mInsightCalls: Array<Record<string, unknown>> = [];
      const mAdapter = new MetaAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: {
          async request(req) {
            if (req.method === 'POST' && req.url.includes('/insights')) {
              mInsightCalls.push(parseJsonBody(req.body));
              return jsonResp({ report_run_id: 'run_bd_1' });
            }
            if (req.url.includes('/run_bd_1/insights')) {
              return jsonResp({
                data: [
                  {
                    date_start: '2026-11-28',
                    campaign_id: '23850001',
                    hourly_stats_aggregated_by_advertiser_time_zone: '14:00:00 - 14:59:59',
                    impressions: '900',
                    clicks: '45',
                    spend: '12.50',
                    actions: [{ action_type: 'purchase', value: '2' }],
                    action_values: [{ action_type: 'purchase', value: '80.00' }],
                  },
                ],
              });
            }
            return jsonResp({ id: 'run_bd_1', async_status: 'Job Completed', async_percent_completion: 100 });
          },
        },
        pollSleep: async () => undefined,
        retryOptions: { sleep: async () => undefined },
      });

      const dowRows = await mAdapter.fetchBreakdown({
        accountExternalId: 'act_9876543210',
        from: '2026-11-28',
        to: '2026-11-28',
        breakdownType: 'DAY_OF_WEEK',
      });
      expect(mInsightCalls[0]?.['breakdowns']).toBeUndefined();
      expect(dowRows[0]?.breakdownValue).toBe('sat');

      const hourDayRows = await mAdapter.fetchBreakdown({
        accountExternalId: 'act_9876543210',
        from: '2026-11-28',
        to: '2026-11-28',
        breakdownType: 'HOUR_X_DAY',
      });
      expect(mInsightCalls[1]?.['breakdowns']).toBe(
        'hourly_stats_aggregated_by_advertiser_time_zone',
      );
      expect(hourDayRows[0]?.breakdownValue).toBe('sat|14');

      await expect(
        mAdapter.fetchBreakdown({
          accountExternalId: 'act_9876543210',
          from: '2026-11-28',
          to: '2026-11-28',
          breakdownType: 'NETWORK',
        }),
      ).rejects.toThrow(NotSupportedError);
    });
  });

  describe('Official API Spec Production Fixes', () => {
    it('GoogleAdapter: composite IDs, REMOVED history, setStatus, negative removal, campaignCriteria geo, per-customer UserData, and partialFailureError', async () => {
      const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
      const googleCreds = {
        clientId: 'g-cid',
        clientSecret: 'g-csec',
        refreshToken: 'g-rtok',
        developerToken: 'g-dtok',
        customerId: '123-456-7890',
      };

      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          const body = parseJsonBody(req.body);
          requests.push({ url: req.url, body });

          const gaql = typeof body['query'] === 'string' ? body['query'] : '';
          if (gaql.includes('FROM customer')) return jsonResp(googleFixtures.customer);
          if (gaql.includes('FROM campaign_criterion')) return jsonResp(googleFixtures.negativeKeywords);
          if (gaql.includes('FROM campaign')) return jsonResp(googleFixtures.campaigns);
          if (gaql.includes('FROM ad_group_ad') && gaql.includes('segments.date')) {
            return jsonResp([
              {
                results: [
                  {
                    customer: { currencyCode: 'USD' },
                    campaign: { id: '9001' },
                    adGroup: { id: '9101' },
                    adGroupAd: { ad: { id: '9201' } },
                    segments: { date: '2026-11-28' },
                    metrics: { impressions: '100', clicks: '10', costMicros: '1000000', conversions: 1, conversionsValue: '10' },
                  },
                ],
              },
            ]);
          }
          if (gaql.includes('FROM keyword_view') && gaql.includes('segments.date')) {
            return jsonResp([
              {
                results: [
                  {
                    customer: { currencyCode: 'USD' },
                    campaign: { id: '9001' },
                    adGroup: { id: '9101' },
                    adGroupCriterion: { criterionId: '9301' },
                    segments: { date: '2026-11-28' },
                    metrics: { impressions: '50', clicks: '5', costMicros: '500000', conversions: 1, conversionsValue: '10' },
                  },
                ],
              },
            ]);
          }
          if (gaql.includes('FROM ad_group_ad')) return jsonResp(googleFixtures.ads);
          if (gaql.includes('FROM ad_group')) return jsonResp(googleFixtures.adGroups);
          if (gaql.includes('FROM keyword_view')) return jsonResp(googleFixtures.keywords);
          if (req.url.includes('offlineUserDataJobs:create')) {
            return jsonResp({ resourceName: 'customers/1234567890/offlineUserDataJobs/909' });
          }
          if (req.url.includes(':uploadClickConversions')) {
            return jsonResp({
              results: [
                {
                  conversionAction: 'customers/1234567890/conversionActions/501',
                  conversionDateTime: '2026-11-30 12:00:00+00:00',
                  gclid: 'gclid_ok',
                },
                {},
              ],
              partialFailureError: {
                code: 3,
                message: 'A partial failure occurred.',
                details: [
                  {
                    errors: [
                      {
                        errorCode: { conversionUploadError: 'EXPIRED_EVENT' },
                        message: 'The click has expired.',
                        location: {
                          fieldPathElements: [{ fieldName: 'conversions', index: 1 }],
                        },
                      },
                    ],
                  },
                ],
              },
            });
          }
          return jsonResp({ results: [{ resourceName: 'customers/1234567890/ok/1' }] });
        },
      };

      const adapter = new GoogleAdapter({
        credentials: googleCreds,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
        retryOptions: { sleep: async () => undefined },
      });

      // 1. listStructure preserves composite IDs & includes REMOVED entities (no status != 'REMOVED' filter)
      const structure = await adapter.listStructure('123-456-7890');
      expect(structure.ads[0]?.externalId).toBe('9101~9201');
      expect(structure.ads[0]?.creativeExternalId).toBe('google-cr-9101~9201');
      expect(structure.keywords[0]?.externalId).toBe('9101~9301');
      expect(structure.negativeKeywords[0]?.externalId).toBe('9001~9401');
      const structureGaqls = requests
        .filter((r) => r.url.includes('googleAds:searchStream'))
        .map((r) => String(r.body['query']));
      const historyQueries = structureGaqls.filter((q) => !q.includes("campaign_criterion.type = 'AD_SCHEDULE'"));
      expect(historyQueries.some((q) => q.includes("status != 'REMOVED'"))).toBe(false);

      // 2. fetchMetrics & fetchQuality emit matching composite IDs
      const adMetrics = await adapter.fetchMetrics({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
        level: 'AD',
      });
      expect(adMetrics[0]?.entityExternalId).toBe('9101~9201');
      const kwMetrics = await adapter.fetchMetrics({
        accountExternalId: '123-456-7890',
        from: '2026-11-28',
        to: '2026-11-28',
        level: 'KEYWORD',
      });
      expect(kwMetrics[0]?.entityExternalId).toBe('9101~9301');
      const quality = await adapter.fetchQuality({ accountExternalId: '123-456-7890' });
      expect(quality[0]?.entityExternalId).toBe('9101~9301');

      // 3. setStatus builds composite resourceNames from either composite externalId or parentExternalId
      await adapter.setStatus(
        {
          platform: 'GOOGLE',
          accountExternalId: '123-456-7890',
          entityType: 'AD',
          externalId: '9201',
          parentExternalId: '9101',
        },
        'PAUSED',
      );
      await adapter.setStatus(
        {
          platform: 'GOOGLE',
          accountExternalId: '123-456-7890',
          entityType: 'KEYWORD',
          externalId: '9101~9301',
        },
        'PAUSED',
      );
      await expect(
        adapter.setStatus(
          {
            platform: 'GOOGLE',
            accountExternalId: '123-456-7890',
            entityType: 'AD',
            externalId: '9201',
          },
          'PAUSED',
        ),
      ).rejects.toThrow(PlatformValidationError);

      const adMutate = requests.find((r) => r.url.includes('adGroupAds:mutate'));
      expect((adMutate?.body['operations'] as Array<{ update: { resourceName: string } }>)[0]?.update.resourceName).toBe(
        'customers/1234567890/adGroupAds/9101~9201',
      );
      const kwMutate = requests.find((r) => r.url.includes('adGroupCriteria:mutate'));
      expect((kwMutate?.body['operations'] as Array<{ update: { resourceName: string } }>)[0]?.update.resourceName).toBe(
        'customers/1234567890/adGroupCriteria/9101~9301',
      );

      // 4. removeNegativeKeyword does not double-prefix {campaignId}~
      await adapter.removeNegativeKeyword(
        {
          platform: 'GOOGLE',
          accountExternalId: '123-456-7890',
          entityType: 'CAMPAIGN',
          externalId: '9001',
        },
        '9001~9401',
      );
      await adapter.removeNegativeKeyword(
        {
          platform: 'GOOGLE',
          accountExternalId: '123-456-7890',
          entityType: 'CAMPAIGN',
          externalId: '9001',
        },
        '9402',
      );
      const negRemoves = requests.filter((r) => r.url.includes('campaignCriteria:mutate'));
      expect((negRemoves[0]?.body['operations'] as Array<{ remove: string }>)[0]?.remove).toBe(
        'customers/1234567890/campaignCriteria/9001~9401',
      );
      expect((negRemoves[1]?.body['operations'] as Array<{ remove: string }>)[0]?.remove).toBe(
        'customers/1234567890/campaignCriteria/9001~9402',
      );

      // 5. updateTargeting mutates campaignCriteria (not adGroupCriteria) with geoTargetConstant
      await adapter.updateTargeting(
        {
          platform: 'GOOGLE',
          accountExternalId: '123-456-7890',
          entityType: 'AD_GROUP',
          externalId: '9101',
          parentExternalId: '9001',
        },
        { geoTargetIds: ['2050', 'geoTargetConstants/2840'] },
      );
      const geoMutate = requests.filter((r) => r.url.includes('campaignCriteria:mutate'))[2];
      const geoOps = geoMutate?.body['operations'] as Array<{
        create: { campaign: string; location: { geoTargetConstant: string } };
      }>;
      expect(geoOps[0]?.create).toEqual({
        campaign: 'customers/1234567890/campaigns/9001',
        location: { geoTargetConstant: 'geoTargetConstants/2050' },
      });
      expect(geoOps[1]?.create.location.geoTargetConstant).toBe('geoTargetConstants/2840');

      // 6. uploadAudienceMembers emits separate UserData per customer
      const unequalUpload = await adapter.uploadAudienceMembers({
        accountExternalId: '123-456-7890',
        audienceExternalId: '908',
        sha256Emails: ['a'.repeat(64), 'b'.repeat(64)],
        sha256Phones: ['c'.repeat(64)],
      });
      expect(unequalUpload.uploaded).toBe(3);
      const addOpsUnpaired = requests.filter((r) => r.url.includes(':addOperations'))[0];
      expect((addOpsUnpaired?.body['operations'] as unknown[]).length).toBe(3);

      const pairedUpload = await adapter.uploadAudienceMembers({
        accountExternalId: '123-456-7890',
        audienceExternalId: '908',
        sha256Emails: ['a'.repeat(64), 'b'.repeat(64)],
        sha256Phones: ['c'.repeat(64), 'd'.repeat(64)],
      });
      expect(pairedUpload.uploaded).toBe(2);
      const addOpsPaired = requests.filter((r) => r.url.includes(':addOperations'))[1];
      expect((addOpsPaired?.body['operations'] as unknown[]).length).toBe(2);

      // 7. sendConversionEvents surfaces partialFailureError per index
      const convRes = await adapter.sendConversionEvents({
        accountExternalId: '123-456-7890',
        trackerExternalId: '501',
        events: [
          {
            eventId: 'ev-ok',
            eventName: 'Purchase',
            eventTimeIso: '2026-11-30T12:00:00Z',
            valueMicros: 10_000_000n,
            currency: 'USD',
            gclid: 'gclid_ok',
          },
          {
            eventId: 'ev-expired',
            eventName: 'Purchase',
            eventTimeIso: '2026-08-01T12:00:00Z',
            valueMicros: 20_000_000n,
            currency: 'USD',
            gclid: 'gclid_expired',
          },
        ],
      });
      expect(convRes.received).toBe(1);
      expect(convRes.failedIndices).toEqual([
        { index: 1, message: 'EXPIRED_EVENT — The click has expired.' },
      ]);
    });

    it('MetaAdapter: multipart /adimages (bytes & sourceUrl + SSRF guard), CAPI fbc format, version-aware lookalike & smart_promotion_type, JPY 0-decimal scaling, targetingsearch, pageId guard, CBO bid_strategy', async () => {
      const metaCreds = {
        appId: 'm-app-1',
        appSecret: 'm-sec-1',
        systemUserToken: 'EAA_TEST',
        adAccountId: 'act_9876543210',
      };
      const calls: Array<{
        method: string;
        url: string;
        body?: Record<string, unknown>;
        headers?: Record<string, string>;
        rawBody?: Uint8Array;
      }> = [];

      const createFakeHttp = (): PlatformHttpClient => ({
        async request(req) {
          const isJson = typeof req.body === 'string';
          calls.push({
            method: req.method,
            url: req.url,
            body: isJson && req.body ? (JSON.parse(req.body as string) as Record<string, unknown>) : undefined,
            headers: req.headers,
            rawBody: req.body instanceof Uint8Array ? req.body : undefined,
          });
          if (req.url === 'https://cdn.example.com/banner.png') {
            return {
              status: 200,
              headers: { 'content-type': 'image/png' },
              bodyText: '',
              bodyBytes: new Uint8Array([137, 80, 78, 71]),
            };
          }
          if (req.url.includes('/adimages')) {
            return jsonResp({
              images: { 'banner.png': { hash: 'img_hash_multi', url: 'https://fbcdn.net/banner.png' } },
            });
          }
          if (req.url.includes('/targetingsearch')) {
            return jsonResp({ data: [{ id: 'beh_1', name: 'Engaged Shoppers' }] });
          }
          if (req.url.includes('/events')) {
            return jsonResp({ events_received: 2 });
          }
          return jsonResp({ id: 'm_id_1' });
        },
      });

      const v22Adapter = new MetaAdapter({
        credentials: metaCreds,
        mode: 'SANDBOX',
        apiVersion: 'v22.0',
        httpClient: createFakeHttp(),
        retryOptions: { sleep: async () => undefined },
      });

      // 1. uploadMediaAsset (IMAGE) uses multipart for both contentBase64 and sourceUrl, and blocks SSRF loopback
      const imgFromUrl = await v22Adapter.uploadMediaAsset({
        accountExternalId: 'act_9876543210',
        kind: 'IMAGE',
        name: 'banner',
        mimeType: 'image/png',
        sourceUrl: 'https://cdn.example.com/banner.png',
      });
      expect(imgFromUrl.externalId).toBe('img_hash_multi');
      const imgPost = calls.find((c) => c.url.includes('/adimages'));
      expect(imgPost?.headers?.['content-type']).toContain('multipart/form-data; boundary=');
      expect(imgPost?.rawBody).toBeInstanceOf(Uint8Array);
      expect(imgPost?.body).toBeUndefined();

      await expect(
        v22Adapter.uploadMediaAsset({
          accountExternalId: 'act_9876543210',
          kind: 'IMAGE',
          name: 'ssrf.png',
          mimeType: 'image/png',
          sourceUrl: 'http://127.0.0.1/secret.png',
        }),
      ).rejects.toThrow(PlatformValidationError);

      // 2. sendConversionEvents formats raw fbclid -> fb.1.<ms>.<fbclid> and keeps existing fb.1.*
      await v22Adapter.sendConversionEvents({
        accountExternalId: 'act_9876543210',
        trackerExternalId: 'px_123',
        events: [
          {
            eventId: 'ev_raw',
            eventName: 'Purchase',
            eventTimeIso: '2026-11-30T10:00:00.000Z',
            valueMicros: 50_000_000n,
            currency: 'USD',
            fbclid: 'IwAR_RAW_CLICK',
          },
          {
            eventId: 'ev_pre',
            eventName: 'Purchase',
            eventTimeIso: '2026-11-30T10:00:00.000Z',
            valueMicros: 50_000_000n,
            currency: 'USD',
            fbclid: 'fb.1.1700000000000.IwAR_EXISTING',
          },
        ],
      });
      const capiCall = calls.find((c) => c.url.includes('/px_123/events'));
      const capiRows = capiCall?.body?.['data'] as Array<{ user_data: { fbc?: string } }>;
      expect(capiRows[0]?.user_data.fbc).toBe(
        `fb.1.${Date.parse('2026-11-30T10:00:00.000Z')}.IwAR_RAW_CLICK`,
      );
      expect(capiRows[1]?.user_data.fbc).toBe('fb.1.1700000000000.IwAR_EXISTING');

      // 3. searchTargetingOptions BEHAVIOR hits /{actId}/targetingsearch?limit_type=behaviors
      const behaviors = await v22Adapter.searchTargetingOptions({
        accountExternalId: 'act_9876543210',
        query: 'shoppers',
        type: 'BEHAVIOR',
      });
      expect(behaviors[0]?.name).toBe('Engaged Shoppers');
      const behReq = calls.find((c) => c.url.includes('/targetingsearch'));
      expect(behReq?.url).toContain('/act_9876543210/targetingsearch');
      expect(behReq?.url).toContain('limit_type=behaviors');

      // 4. publishCreative rejects missing or '0' pageId
      await expect(
        v22Adapter.publishCreative({
          accountExternalId: 'act_9876543210',
          type: 'IMAGE',
          name: 'No Page Creative',
          pageId: '0',
        }),
      ).rejects.toThrow(PlatformValidationError);

      // 5. updateAdGroupBid omits bid_strategy when not passed (CBO-safe)
      await v22Adapter.updateAdGroupBid(
        {
          platform: 'META',
          accountExternalId: 'act_9876543210',
          entityType: 'AD_GROUP',
          externalId: 'm_set_1',
        },
        createMoney(1_500_000n, 'USD'),
      );
      const bidUpdateCall = calls.find((c) => c.url.endsWith('/m_set_1'));
      expect(bidUpdateCall?.body).toEqual({ bid_amount: '150' });

      // 6. v22.0 Lookalike includes country; v27.0 omits country; v25+ omits smart_promotion_type; JPY 0-decimal scaling
      await v22Adapter.createLookalikeAudience({
        accountExternalId: 'act_9876543210',
        sourceAudienceExternalId: 'm_aud_1',
        name: 'LAL v22',
        country: 'bd',
        ratio: 0.01,
      });
      const lalV22 = calls.filter((c) => c.url.includes('/customaudiences')).pop();
      expect(lalV22?.body?.['lookalike_spec']).toEqual({
        type: 'similarity',
        ratio: 0.01,
        country: 'BD',
      });

      const v27Adapter = new MetaAdapter({
        credentials: metaCreds,
        mode: 'SANDBOX',
        apiVersion: 'v27.0',
        httpClient: createFakeHttp(),
        retryOptions: { sleep: async () => undefined },
      });

      await v27Adapter.createLookalikeAudience({
        accountExternalId: 'act_9876543210',
        sourceAudienceExternalId: 'm_aud_1',
        name: 'LAL v27',
        country: 'bd',
        ratio: 0.01,
      });
      const lalV27 = calls.filter((c) => c.url.includes('/customaudiences')).pop();
      expect(lalV27?.body?.['lookalike_spec']).toEqual({
        type: 'similarity',
        ratio: 0.01,
      });

      await v27Adapter.publishCampaignTree({
        accountExternalId: 'act_9876543210',
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Japan Launch',
          currency: 'JPY',
          dailyBudgetMicros: '50000000', // 50 JPY (0-decimal minor unit = '50')
          advantagePlusShopping: true,
          adSets: [],
        },
      });
      const jpyCmpCall = calls.filter((c) => c.url.includes('/campaigns')).pop();
      expect(jpyCmpCall?.body?.['daily_budget']).toBe('50');
      expect(jpyCmpCall?.body?.['smart_promotion_type']).toBeUndefined();
    });

    it('translates Wizard audience & placements into Meta targeting spec, fetches promote_pages, and publishes Google geoTargets & languages campaignCriteria', async () => {
      const targeting = buildMetaTargetingSpec(
        {
          ageMin: 22,
          ageMax: 45,
          genders: ['MALE'],
          geo: ['bd', 'us'],
          interests: [{ id: '6003139266461', name: 'Shopping' }],
          behaviors: [{ id: '6002714898572', name: 'Engaged Shoppers' }],
          customAudienceIds: ['m_aud_1'],
        },
        ['facebook_feed', 'instagram_reels'],
      );
      expect(targeting).toEqual({
        age_min: 22,
        age_max: 45,
        genders: [1],
        geo_locations: { countries: ['BD', 'US'] },
        custom_audiences: [{ id: 'm_aud_1' }],
        flexible_spec: [
          { interests: [{ id: '6003139266461', name: 'Shopping' }] },
          { behaviors: [{ id: '6002714898572', name: 'Engaged Shoppers' }] },
        ],
        publisher_platforms: ['facebook', 'instagram'],
        facebook_positions: ['feed'],
        instagram_positions: ['reels'],
      });

      const metaCalls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = [];
      const metaHttp: PlatformHttpClient = {
        async request(req) {
          const body = parseJsonBody(req.body);
          metaCalls.push({ method: req.method, url: req.url, body });
          if (req.url.includes('/promote_pages')) {
            return jsonResp({
              data: [
                {
                  id: 'pg_999',
                  name: 'Global Brand Official',
                  category: 'Electronics',
                  instagram_accounts: { data: [{ id: 'ig_888' }] },
                },
              ],
            });
          }
          return jsonResp({ id: 'm_new_1' });
        },
      };

      const metaAdapter = new MetaAdapter({
        credentials: {
          appId: 'm-app-1',
          appSecret: 'm-sec-1',
          systemUserToken: 'EAA_TEST',
          adAccountId: 'act_9876543210',
        },
        mode: 'SANDBOX',
        apiVersion: 'v22.0',
        httpClient: metaHttp,
        retryOptions: { sleep: async () => undefined },
      });

      const pages = await metaAdapter.listPromotablePages('9876543210');
      expect(pages).toEqual([
        {
          id: 'pg_999',
          name: 'Global Brand Official',
          category: 'Electronics',
          instagramActorId: 'ig_888',
        },
      ]);
      expect(metaCalls.some((c) => c.url.includes('/act_9876543210/promote_pages'))).toBe(true);

      await metaAdapter.publishCampaignTree({
        accountExternalId: 'act_9876543210',
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Wizard Targeting Test',
          objective: 'OUTCOME_SALES',
          dailyBudgetMicros: '25000000',
          currency: 'USD',
          adSets: [
            {
              name: 'Ad Set 1',
              optimizationGoal: 'LINK_CLICKS',
              billingEvent: 'IMPRESSIONS',
              audience: {
                ageMin: 21,
                ageMax: 40,
                genders: ['FEMALE'],
                geo: ['BD'],
                interests: [{ id: '6003139266461', name: 'Shopping' }],
              },
              placements: ['instagram_stories'],
              ads: [],
            },
          ],
        },
      });
      const adSetPost = metaCalls.find((c) => c.url.includes('/adsets'));
      expect(adSetPost?.body?.['targeting']).toEqual({
        age_min: 21,
        age_max: 40,
        genders: [2],
        geo_locations: { countries: ['BD'] },
        flexible_spec: [{ interests: [{ id: '6003139266461', name: 'Shopping' }] }],
        publisher_platforms: ['instagram'],
        instagram_positions: ['story'],
      });

      const googleCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
      const googleHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          const body = parseJsonBody(req.body);
          googleCalls.push({ url: req.url, body });
          if (req.url.includes('googleAds:mutate')) return googleMutateResponse(body);
          if (req.url.includes('campaignBudgets:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaignBudgets/901' }] });
          }
          if (req.url.includes('campaigns:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaigns/902' }] });
          }
          if (req.url.includes('campaignCriteria:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaignCriteria/906' }] });
          }
          return jsonResp({ results: [] });
        },
      };

      const googleAdapter = new GoogleAdapter({
        credentials: {
          clientId: 'g-client-id',
          clientSecret: 'g-client-secret',
          refreshToken: 'g-refresh-token',
          developerToken: 'g-dev-token',
          customerId: '123-456-7890',
        },
        mode: 'SANDBOX',
        httpClient: googleHttp,
        retryOptions: { sleep: async () => undefined },
      });

      await googleAdapter.publishCampaignTree({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Geo & Language Search',
          channelType: 'SEARCH',
          dailyBudgetMicros: '25000000',
          currency: 'USD',
          geoTargets: ['BD', 'US'],
          languages: ['en'],
          adGroups: [],
        },
      });
      const criteriaCall = googleCalls.find((c) => c.url.includes('googleAds:mutate'));
      const criteriaOps = googleOperations(criteriaCall?.body, 'campaignCriterion');
      expect(criteriaOps).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            create: expect.objectContaining({
              location: { geoTargetConstant: 'geoTargetConstants/2050' },
            }),
          }),
          expect.objectContaining({
            create: expect.objectContaining({
              location: { geoTargetConstant: 'geoTargetConstants/2840' },
            }),
          }),
          expect.objectContaining({
            create: expect.objectContaining({
              language: { languageConstant: 'languageConstants/1000' },
            }),
          }),
        ]),
      );
    });

    it('validates Google RSA character/count rules locally and publishes multi-AdGroup & multi-AdSet trees (Meta ABO)', async () => {
      const googleHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          if (req.url.includes('googleAds:mutate')) return googleMutateResponse(parseJsonBody(req.body));
          if (req.url.includes('campaignBudgets:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaignBudgets/901' }] });
          }
          if (req.url.includes('campaigns:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/campaigns/902' }] });
          }
          if (req.url.includes('adGroups:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/adGroups/903' }] });
          }
          if (req.url.includes('adGroupAds:mutate')) {
            return jsonResp({ results: [{ resourceName: 'customers/1234567890/adGroupAds/904' }] });
          }
          return jsonResp({ results: [] });
        },
      };

      const googleAdapter = new GoogleAdapter({
        credentials: {
          clientId: 'g-client-id',
          clientSecret: 'g-client-secret',
          refreshToken: 'g-refresh-token',
          developerToken: 'g-dev-token',
          customerId: '123-456-7890',
        },
        mode: 'SANDBOX',
        httpClient: googleHttp,
        retryOptions: { sleep: async () => undefined },
      });

      const badRsa = await googleAdapter.validateDraft({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Bad RSA Search',
          channelType: 'SEARCH',
          dailyBudgetMicros: '25000000',
          adGroups: [
            {
              name: 'AG 1',
              ads: [
                {
                  type: 'RSA',
                  headlines: ['Only one', 'This headline clearly exceeds thirty characters'],
                  descriptions: ['Only one desc'],
                  finalUrl: 'https://www.globalbrand.com.bd/',
                },
              ],
            },
          ],
        },
      });
      expect(badRsa.valid).toBe(false);
      expect(badRsa.errors.map((e) => e.code)).toEqual(
        expect.arrayContaining(['RSA_HEADLINE_COUNT', 'RSA_HEADLINE_TOO_LONG', 'RSA_DESCRIPTION_COUNT']),
      );

      const multiGoogle = await googleAdapter.publishCampaignTree({
        accountExternalId: '123-456-7890',
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Multi AdGroup Campaign',
          channelType: 'SEARCH',
          dailyBudgetMicros: '25000000',
          currency: 'USD',
          adGroups: [
            {
              name: 'Laptops AG',
              ads: [
                {
                  name: 'RSA A',
                  type: 'RSA',
                  headlines: ['Shop Laptops', 'Official Store', 'Warranty Included'],
                  descriptions: ['Fast nationwide delivery.', 'Order genuine laptops today.'],
                  finalUrl: 'https://www.globalbrand.com.bd/laptops',
                },
                {
                  name: 'RSA B',
                  type: 'RSA',
                  headlines: ['Pro Laptops', '2026 Models', 'Authorized Dealer'],
                  descriptions: ['Explore newest releases.', 'Full manufacturer warranty.'],
                  finalUrl: 'https://www.globalbrand.com.bd/laptops',
                },
              ],
            },
            {
              name: 'Monitors AG',
              ads: [
                {
                  name: 'Monitor RSA',
                  type: 'RSA',
                  headlines: ['4K Monitors', 'Gaming Displays', 'Best Prices BD'],
                  descriptions: ['Crystal clear IPS panels.', 'Authorized reseller store.'],
                  finalUrl: 'https://www.globalbrand.com.bd/monitors',
                },
              ],
            },
          ],
        },
      });
      expect(multiGoogle.adGroups).toHaveLength(2);
      expect(multiGoogle.adGroups[0]?.ads).toHaveLength(2);
      expect(multiGoogle.adGroups[1]?.ads).toHaveLength(1);

      const campaignPayloads: Array<Record<string, unknown>> = [];
      const adSetPayloads: Array<Record<string, unknown>> = [];
      let metaIdSeq = 0;
      const metaHttp: PlatformHttpClient = {
        async request(req) {
          const body = parseJsonBody(req.body);
          if (req.url.includes('/campaigns')) {
            campaignPayloads.push(body);
            if (body['execution_options']) return jsonResp({ success: true });
          }
          if (req.url.includes('/adsets')) {
            adSetPayloads.push(body);
          }
          metaIdSeq += 1;
          return jsonResp({ id: `m_${metaIdSeq}` });
        },
      };

      const metaAdapter = new MetaAdapter({
        credentials: {
          appId: 'm-app-1',
          appSecret: 'm-sec-1',
          systemUserToken: 'EAA_TEST',
          adAccountId: 'act_9876543210',
        },
        mode: 'SANDBOX',
        apiVersion: 'v26.0',
        httpClient: metaHttp,
        retryOptions: { sleep: async () => undefined },
      });

      const metaDraft = {
        accountExternalId: 'act_9876543210',
        platform: 'META',
        kind: 'CAMPAIGN',
        payload: {
          name: 'Multi AdSet ABO Split',
          objective: 'OUTCOME_SALES',
          currency: 'USD',
          pageId: '1029384756',
          adSets: [
            {
              name: 'Ad Set 1',
              dailyBudgetMicros: '15000000',
              optimizationGoal: 'LINK_CLICKS',
              billingEvent: 'IMPRESSIONS',
              audience: { geo: ['BD'] },
              ads: [
                {
                  name: 'Set 1 Ad A',
                  creative: {
                    type: 'IMAGE',
                    pageId: '1029384756',
                    primaryText: 'Text 1A',
                    headline: 'Headline 1A',
                    callToAction: 'SHOP_NOW',
                    linkUrl: 'https://www.globalbrand.com.bd/',
                    mediaRef: 'hash_1a',
                  },
                },
                {
                  name: 'Set 1 Ad B',
                  creative: {
                    type: 'IMAGE',
                    pageId: '1029384756',
                    primaryText: 'Text 1B',
                    headline: 'Headline 1B',
                    callToAction: 'LEARN_MORE',
                    linkUrl: 'https://www.globalbrand.com.bd/',
                    mediaRef: 'hash_1b',
                  },
                },
              ],
            },
            {
              name: 'Ad Set 2',
              dailyBudgetMicros: '20000000',
              optimizationGoal: 'LINK_CLICKS',
              billingEvent: 'IMPRESSIONS',
              audience: { geo: ['US'] },
              ads: [
                {
                  name: 'Set 2 Ad A',
                  creative: {
                    type: 'IMAGE',
                    pageId: '1029384756',
                    primaryText: 'Text 2A',
                    headline: 'Headline 2A',
                    callToAction: 'SHOP_NOW',
                    linkUrl: 'https://www.globalbrand.com.bd/',
                    mediaRef: 'hash_2a',
                  },
                },
              ],
            },
          ],
        },
      } as const;
      expect((await metaAdapter.validateDraft(metaDraft)).valid).toBe(true);
      const multiMeta = await metaAdapter.publishCampaignTree(metaDraft);
      expect(campaignPayloads).toEqual([
        expect.objectContaining({ status: 'PAUSED', is_adset_budget_sharing_enabled: false, execution_options: ['validate_only'] }),
        expect.objectContaining({ status: 'PAUSED', is_adset_budget_sharing_enabled: false }),
      ]);
      expect(campaignPayloads[1]?.['execution_options']).toBeUndefined();
      expect(multiMeta.adGroups).toHaveLength(2);
      expect(multiMeta.adGroups[0]?.ads).toHaveLength(2);
      expect(multiMeta.adGroups[1]?.ads).toHaveLength(1);
      expect(adSetPayloads[0]?.['daily_budget']).toBe('1500');
      expect(adSetPayloads[1]?.['daily_budget']).toBe('2000');
    });
  });
});
