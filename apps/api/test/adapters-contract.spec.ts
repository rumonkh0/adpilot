import { createMoney } from '@adpilot/shared';
import { GoogleAdapter } from '../src/adapters/google/google.adapter';
import { MetaAdapter } from '../src/adapters/meta/meta.adapter';
import {
  AuthError,
  NotSupportedError,
  PermissionError,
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

describe('Real Adapter Contract Tests against Fixtures (Zero Network)', () => {
  describe('GoogleAdapter (REST v18)', () => {
    const credentials = {
      clientId: 'g-client-id',
      clientSecret: 'g-client-secret',
      refreshToken: 'g-refresh-token',
      developerToken: 'g-dev-token',
      customerId: '123-456-7890',
      loginCustomerId: '999-000-1111',
    };

    it('normalizes accounts, structure, metrics (BigInt micros), breakdowns, search terms, and auction insights', async () => {
      const apiLogs: ApiCallLogEntry[] = [];
      const capturedRequests: PlatformHttpRequest[] = [];

      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          capturedRequests.push(req);
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp(googleFixtures.oauthToken);
          }
          const body = req.body ? (JSON.parse(req.body) as { query?: string }) : {};
          const gaql = body.query ?? '';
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
          const body = req.body ? (JSON.parse(req.body) as Record<string, unknown>) : {};
          mutatePayloads.push({ url: req.url, body });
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
        (p) => p.url.includes('campaigns:mutate') && p.body['validateOnly'] === false,
      );
      const ops = campaignCreateOp?.body['operations'] as Array<{ create: { status: string } }>;
      expect(ops[0]?.create.status).toBe('PAUSED');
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
  });

  describe('MetaAdapter (Graph Marketing API v21.0)', () => {
    const credentials = {
      appId: 'meta-app-1',
      appSecret: 'meta-secret-1',
      systemUserToken: 'EAA_FAKE_SYSTEM_USER_TOKEN',
      adAccountId: 'act_9876543210',
    };

    it('normalizes structure, minor-unit budgets, async insights polling, decimal spend -> BigInt micros, and video funnel', async () => {
      let pollCount = 0;
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.method === 'POST' && req.url.includes('/insights')) {
            return jsonResp({ report_run_id: 'run_555' });
          }
          if (req.url.includes('/run_555/insights')) {
            const isPlacement = req.url.includes('placement') || pollCount > 2;
            return jsonResp(
              isPlacement
                ? metaFixtures.placementBreakdownRows
                : metaFixtures.insightsReportRows,
            );
          }
          if (req.url.includes('/run_555')) {
            pollCount += 1;
            return jsonResp({
              id: 'run_555',
              async_status: pollCount === 1 ? 'Job Running' : 'Job Completed',
              async_percent_completion: pollCount === 1 ? 50 : 100,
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
      expect(structure.ads[0]?.qualityRanking).toBe('BELOW_AVERAGE_20');

      const metrics = await adapter.fetchMetrics({
        accountExternalId: 'act_9876543210',
        from: '2026-11-28',
        to: '2026-11-28',
        level: 'AD',
      });
      expect(pollCount).toBe(2); // Polled Job Running -> Job Completed
      expect(metrics).toHaveLength(1);
      // "42.75" -> 42_750_000n micros (zero float!)
      expect(metrics[0]?.costMicros).toBe(42_750_000n);
      expect(metrics[0]?.conversions).toBe('6.0000');
      expect(metrics[0]?.conversionValueMicros).toBe(234_500_000n);
      expect(metrics[0]?.reach).toBe(4100);
      expect(metrics[0]?.videoViews3s).toBe(7400);
      expect(metrics[0]?.thruPlays).toBe(2800);
      expect(metrics[0]?.videoP100).toBe(1200);

      // Google-only features throw NotSupportedError
      await expect(adapter.fetchSearchTerms()).rejects.toThrow(NotSupportedError);
      await expect(adapter.fetchAuctionInsights()).rejects.toThrow(NotSupportedError);
    });

    it('ALWAYS creates Meta campaigns PAUSED with minor-unit budgets and reports missing scopes in checkConnection', async () => {
      const sentBodies: Array<Record<string, unknown>> = [];
      const fakeHttp: PlatformHttpClient = {
        async request(req) {
          if (req.url.includes('/me/permissions')) {
            return jsonResp(metaFixtures.permissionsMissingAdsRead);
          }
          if (req.method === 'POST' && req.url.includes('/campaigns')) {
            sentBodies.push(JSON.parse(req.body ?? '{}') as Record<string, unknown>);
            return jsonResp({ id: 'meta_new_999' });
          }
          if (req.method === 'POST' && req.url.includes('/meta_new_999')) {
            sentBodies.push(JSON.parse(req.body ?? '{}') as Record<string, unknown>);
            return jsonResp({ success: true });
          }
          return jsonResp({ error: { code: 200, message: 'No access to act_9876543210' } }, 403);
        },
      };

      const adapter = new MetaAdapter({
        credentials,
        mode: 'SANDBOX',
        httpClient: fakeHttp,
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
    });
  });
});
