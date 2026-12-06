import { Platform } from '@adpilot/shared';
import { GoogleAdapter } from '../src/adapters/google/google.adapter';
import { MetaAdapter } from '../src/adapters/meta/meta.adapter';
import { MockAdapter } from '../src/adapters/mock/mock.adapter';
import { PlatformAdapter } from '../src/adapters/platform-adapter.interface';
import {
  getDefaultSyncJobs,
  getIncrementalSyncJobs,
  getSupportedBreakdownTypes,
  getSupportedMetricLevels,
  PLATFORM_CAPABILITIES,
  PlatformCapability,
  supportsBreakdownType,
  supportsCapability,
  supportsSyncJob,
} from '../src/adapters/platform-capabilities';
import { NotSupportedError } from '../src/common/errors/adpilot.error';
import { PlatformHttpClient, PlatformHttpResponse } from '../src/common/resilience/http-client';
import googleFixtures from './fixtures/google-ads.fixtures.json';

function jsonResp(body: unknown, status = 200): PlatformHttpResponse {
  return {
    status,
    headers: {},
    bodyText: JSON.stringify(body),
  };
}

function createGoogleStubHttpClient(): PlatformHttpClient {
  return {
    async request(req) {
      if (req.url.includes('oauth2.googleapis.com/token')) {
        return jsonResp(googleFixtures.oauthToken);
      }
      if (req.url.includes(':generateKeywordIdeas')) {
        return jsonResp({ results: [] });
      }
      if (req.url.includes(':mutate')) {
        return jsonResp({
          results: [{ resourceName: 'customers/1234567890/resources/999' }],
        });
      }
      return jsonResp([]);
    },
  };
}

function createMetaStubHttpClient(): PlatformHttpClient {
  return {
    async request(req) {
      if (req.method === 'POST' && req.url.includes('/insights')) {
        return jsonResp({ report_run_id: 'run_cap_1' });
      }
      if (req.url.includes('/run_cap_1/insights')) {
        return jsonResp({ data: [] });
      }
      if (req.url.includes('/run_cap_1')) {
        return jsonResp({ id: 'run_cap_1', async_status: 'Job Completed', async_percent_completion: 100 });
      }
      if (req.method === 'GET' && new URL(req.url).searchParams.get('fields') === 'business') {
        return jsonResp({ business: { id: 'meta-business-123' } });
      }
      if (req.method === 'POST') {
        return jsonResp({ id: 'meta-999' });
      }
      return jsonResp({ data: [] });
    },
  };
}

function createRealAdapter(platform: Platform): PlatformAdapter {
  if (platform === 'GOOGLE') {
    return new GoogleAdapter({
      credentials: {
        clientId: 'g-cid',
        clientSecret: 'g-csec',
        refreshToken: 'g-rtok',
        developerToken: 'g-dev',
        customerId: '123-456-7890',
      },
      mode: 'SANDBOX',
      httpClient: createGoogleStubHttpClient(),
      retryOptions: { sleep: async () => undefined },
    });
  }

  return new MetaAdapter({
    credentials: {
      appId: 'm-app',
      appSecret: 'm-sec',
      systemUserToken: 'm-tok',
      adAccountId: 'act_123456',
    },
    mode: 'SANDBOX',
    httpClient: createMetaStubHttpClient(),
    retryOptions: { sleep: async () => undefined },
  });
}

type AdapterCapability = Exclude<PlatformCapability, 'QUALITY_SCORE'>;

const CAPABILITY_INVOKERS: Record<
  AdapterCapability,
  (adapter: PlatformAdapter, accountExternalId: string, platform: Platform) => Promise<unknown>
> = {
  SEARCH_TERMS: (adapter, accountExternalId) =>
    adapter.fetchSearchTerms({ accountExternalId, from: '2026-11-28', to: '2026-11-28' }),
  AUCTION_INSIGHTS: (adapter, accountExternalId) =>
    adapter.fetchAuctionInsights({ accountExternalId, from: '2026-11-28', to: '2026-11-28' }),
  KEYWORD_METRICS: (adapter, accountExternalId) =>
    adapter.fetchMetrics({
      accountExternalId,
      from: '2026-11-28',
      to: '2026-11-28',
      level: 'KEYWORD',
    }),
  NETWORK_BREAKDOWN: (adapter, accountExternalId) =>
    adapter.fetchBreakdown({
      accountExternalId,
      from: '2026-11-28',
      to: '2026-11-28',
      breakdownType: 'NETWORK',
    }),
  PLACEMENT_BREAKDOWN: (adapter, accountExternalId) =>
    adapter.fetchBreakdown({
      accountExternalId,
      from: '2026-11-28',
      to: '2026-11-28',
      breakdownType: 'PLACEMENT',
    }),
  AGE_GENDER_BREAKDOWN: (adapter, accountExternalId) =>
    adapter.fetchBreakdown({
      accountExternalId,
      from: '2026-11-28',
      to: '2026-11-28',
      breakdownType: 'AGE_GENDER',
    }),
  KEYWORDS: (adapter, accountExternalId, platform) =>
    adapter.addKeywords(
      { platform, accountExternalId, entityType: 'AD_GROUP', externalId: 'ag-1' },
      [{ text: 'laptop price', matchType: 'EXACT' }],
    ),
  NEGATIVE_KEYWORDS: (adapter, accountExternalId, platform) =>
    adapter.addNegativeKeywords(
      { platform, accountExternalId, entityType: 'CAMPAIGN', externalId: 'cmp-1' },
      [{ text: 'free', matchType: 'PHRASE', source: 'manual' }],
    ),
  KEYWORD_IDEAS: (adapter, accountExternalId) =>
    adapter.generateKeywordIdeas({
      accountExternalId,
      currency: 'USD',
      seedKeywords: ['laptop'],
      languageId: '1000',
      geoTargetIds: ['2050'],
    }),
  LOOKALIKE_AUDIENCES: (adapter, accountExternalId) =>
    adapter.createLookalikeAudience({
      accountExternalId,
      sourceAudienceExternalId: 'aud-1',
      name: 'Lookalike 1%',
      country: 'BD',
      ratio: 0.01,
    }),
  META_INSTANT_FORM: (adapter, accountExternalId) =>
    adapter.createExtension({
      accountExternalId,
      kind: 'META_INSTANT_FORM',
      name: 'Lead Form',
      spec: { pageId: '111', privacyPolicyUrl: 'https://example.com/privacy' },
    }),
  PROMOTABLE_PAGES: (adapter, accountExternalId) => adapter.listPromotablePages(accountExternalId),
  LEAD_FORMS: (adapter, accountExternalId) => adapter.fetchLeads(accountExternalId, 'form-1'),
  EXPERIMENTS: (adapter, accountExternalId) =>
    adapter.createExperiment({
      accountExternalId,
      name: 'Holdout Test',
      controlCampaignExternalId: 'cmp-1',
      treatmentCampaignExternalId: 'cmp-2',
      trafficSplitPct: 50,
    }),
};

describe('Platform Capabilities Contract', () => {
  it.each(['GOOGLE', 'META'] as const)(
    'MockAdapter and real adapter agree with PLATFORM_CAPABILITIES for %s',
    async (platform) => {
      const mockAdapter = new MockAdapter(platform);
      const realAdapter = createRealAdapter(platform);
      const mockAccountId = (await mockAdapter.listAccounts())[0]!.externalId;
      const realAccountId = platform === 'GOOGLE' ? '123-456-7890' : 'act_123456';

      for (const [capability, invoke] of Object.entries(CAPABILITY_INVOKERS) as Array<
        [
          AdapterCapability,
          (adapter: PlatformAdapter, accountExternalId: string, p: Platform) => Promise<unknown>,
        ]
      >) {
        const supported = supportsCapability(platform, capability);

        if (supported) {
          await expect(invoke(mockAdapter, mockAccountId, platform)).resolves.toBeDefined();
          await expect(invoke(realAdapter, realAccountId, platform)).resolves.toBeDefined();
        } else {
          await expect(invoke(mockAdapter, mockAccountId, platform)).rejects.toThrow(
            NotSupportedError,
          );
          await expect(invoke(realAdapter, realAccountId, platform)).rejects.toThrow(
            NotSupportedError,
          );
        }
      }
    },
  );

  it('derives sync job eligibility consistently from PLATFORM_CAPABILITIES', () => {
    expect(PLATFORM_CAPABILITIES.GOOGLE.has('SEARCH_TERMS')).toBe(true);
    expect(PLATFORM_CAPABILITIES.META.has('SEARCH_TERMS')).toBe(false);

    expect(supportsSyncJob('GOOGLE', 'SEARCH_TERMS')).toBe(true);
    expect(supportsSyncJob('META', 'SEARCH_TERMS')).toBe(false);
    expect(supportsSyncJob('META', 'METRICS_DAILY')).toBe(true);

    expect(getDefaultSyncJobs('GOOGLE')).toEqual([
      'ACCOUNTS',
      'STRUCTURE',
      'METRICS_DAILY',
      'BREAKDOWNS',
      'SEARCH_TERMS',
      'QUALITY',
    ]);
    expect(getDefaultSyncJobs('META')).toEqual([
      'ACCOUNTS',
      'STRUCTURE',
      'METRICS_DAILY',
      'BREAKDOWNS',
      'QUALITY',
    ]);

    expect(getIncrementalSyncJobs('GOOGLE')).toEqual([
      'METRICS_DAILY',
      'BREAKDOWNS',
      'SEARCH_TERMS',
      'QUALITY',
    ]);
    expect(getIncrementalSyncJobs('META')).toEqual(['METRICS_DAILY', 'BREAKDOWNS', 'QUALITY']);

    expect(getSupportedMetricLevels('GOOGLE')).toEqual(['CAMPAIGN', 'AD_GROUP', 'AD', 'KEYWORD']);
    expect(getSupportedMetricLevels('META')).toEqual(['CAMPAIGN', 'AD_GROUP', 'AD']);

    expect(getSupportedBreakdownTypes('GOOGLE')).toContain('NETWORK');
    expect(getSupportedBreakdownTypes('GOOGLE')).not.toContain('PLACEMENT');
    expect(getSupportedBreakdownTypes('META')).toContain('PLACEMENT');
    expect(getSupportedBreakdownTypes('META')).not.toContain('NETWORK');
    expect(supportsBreakdownType('GOOGLE', 'COUNTRY')).toBe(true);
    expect(supportsBreakdownType('META', 'HOUR_X_DAY')).toBe(true);
  });
});
