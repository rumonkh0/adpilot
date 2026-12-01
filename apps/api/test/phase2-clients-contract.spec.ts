import { Ga4DataClient } from '../src/adapters/google-marketing/ga4.client';
import { SearchConsoleClient } from '../src/adapters/google-marketing/gsc.client';
import { AuthError, PermissionError } from '../src/common/errors/adpilot.error';
import {
  ApiCallLogEntry,
  PlatformHttpClient,
  PlatformHttpResponse,
} from '../src/common/resilience/http-client';

function jsonResp(body: unknown, status = 200): PlatformHttpResponse {
  return { status, headers: {}, bodyText: JSON.stringify(body) };
}

describe('Official GA4 Data API v1beta & Google Search Console API v3 Contract Tests (Zero Network)', () => {
  it('Ga4DataClient exchanges OAuth token, queries :runReport, normalizes YYYYMMDD dates and e-commerce funnel events, and logs calls safely', async () => {
    const apiLogs: ApiCallLogEntry[] = [];
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};

    const fakeHttp: PlatformHttpClient = {
      async request(req) {
        if (req.url.includes('oauth2.googleapis.com/token')) {
          return jsonResp({ access_token: 'ga4-access-tok', expires_in: 3600 });
        }
        capturedUrl = req.url;
        capturedBody = typeof req.body === 'string' ? (JSON.parse(req.body) as Record<string, unknown>) : {};
        return jsonResp({
          rows: [
            {
              dimensionValues: [
                { value: '20261130' },
                { value: 'session_start' },
                { value: 'google_ads' },
                { value: 'mobile' },
                { value: '/winter-drop' },
              ],
              metricValues: [{ value: '500' }],
            },
            {
              dimensionValues: [
                { value: '20261130' },
                { value: 'begin_checkout' },
                { value: 'google_ads' },
                { value: 'mobile' },
                { value: '/winter-drop' },
              ],
              metricValues: [{ value: '60' }],
            },
            {
              dimensionValues: [
                { value: '20261130' },
                { value: 'purchase' },
                { value: 'google_ads' },
                { value: 'mobile' },
                { value: '/winter-drop' },
              ],
              metricValues: [{ value: '18' }],
            },
          ],
        });
      },
    };

    const client = new Ga4DataClient({
      credentials: {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'ga4-ref',
        propertyId: 'properties/334455667',
      },
      mode: 'SANDBOX',
      httpClient: fakeHttp,
      apiCallLogger: (e) => {
        apiLogs.push(e);
      },
    });

    const rows = await client.fetchFunnelSteps('2026-11-01', '2026-11-30');
    expect(capturedUrl).toBe(
      'https://analyticsdata.googleapis.com/v1beta/properties/334455667:runReport',
    );
    expect(capturedBody['dateRanges']).toEqual([{ startDate: '2026-11-01', endDate: '2026-11-30' }]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      date: '2026-11-30',
      step: 'VISIT',
      source: 'google_ads',
      device: 'mobile',
      landingPage: '/winter-drop',
      count: 500,
    });
    expect(rows[1]?.step).toBe('CHECKOUT');
    expect(rows[2]?.step).toBe('PURCHASE');
    expect(apiLogs).toHaveLength(1);
    expect(apiLogs[0]?.endpoint).not.toContain('ga4-ref');

    // Maps 403 -> PermissionError
    const permClient = new Ga4DataClient({
      credentials: { clientId: 'c', clientSecret: 's', refreshToken: 'r', propertyId: '123' },
      mode: 'SANDBOX',
      httpClient: {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp({ access_token: 'tok', expires_in: 3600 });
          }
          return jsonResp({ error: { message: 'Missing analytics.readonly scope' } }, 403);
        },
      },
    });
    await expect(permClient.fetchFunnelSteps('2026-11-01', '2026-11-30')).rejects.toThrow(
      PermissionError,
    );
  });

  it('SearchConsoleClient queries official webmasters/v3 searchAnalytics/query and normalizes organic rows', async () => {
    let capturedUrl = '';
    const fakeHttp: PlatformHttpClient = {
      async request(req) {
        if (req.url.includes('oauth2.googleapis.com/token')) {
          return jsonResp({ access_token: 'gsc-access-tok', expires_in: 3600 });
        }
        capturedUrl = req.url;
        return jsonResp({
          rows: [
            {
              keys: ['2026-11-30', 'buy sneakers online', 'https://store.example.com/sneakers'],
              clicks: 145,
              impressions: 820,
              ctr: 0.1768,
              position: 1.4,
            },
          ],
        });
      },
    };

    const client = new SearchConsoleClient({
      credentials: {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'gsc-ref',
        siteUrl: 'https://store.example.com',
      },
      mode: 'SANDBOX',
      httpClient: fakeHttp,
    });

    const rows = await client.fetchSearchAnalytics('2026-11-01', '2026-11-30');
    expect(capturedUrl).toBe(
      'https://searchconsole.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fstore.example.com/searchAnalytics/query',
    );
    expect(rows).toEqual([
      {
        date: '2026-11-30',
        query: 'buy sneakers online',
        page: 'https://store.example.com/sneakers',
        clicks: 145,
        impressions: 820,
        position: 1.4,
      },
    ]);

    // Maps OAuth failure -> AuthError
    const authClient = new SearchConsoleClient({
      credentials: { clientId: 'c', clientSecret: 's', refreshToken: 'bad', siteUrl: 'https://x.com' },
      mode: 'SANDBOX',
      httpClient: {
        async request() {
          return jsonResp({ error: 'invalid_grant' }, 401);
        },
      },
    });
    await expect(authClient.fetchSearchAnalytics('2026-11-01', '2026-11-30')).rejects.toThrow(
      AuthError,
    );
  });
});
