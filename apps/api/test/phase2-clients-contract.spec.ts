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

  it('uses GA4 key events and rejects a truncated report even when the first page is short', async () => {
    const reportBodies: Record<string, unknown>[] = [];
    const client = new Ga4DataClient({
      credentials: { clientId: 'c', clientSecret: 's', refreshToken: 'r', propertyId: '123' },
      mode: 'SANDBOX',
      httpClient: {
        async request(req) {
          if (req.url.includes('oauth2.googleapis.com/token')) {
            return jsonResp({ access_token: 'tok', expires_in: 3600 });
          }
          reportBodies.push(JSON.parse(String(req.body)) as Record<string, unknown>);
          return jsonResp({ rowCount: 2, rows: [{ dimensionValues: [{ value: '20261130' }] }] });
        },
      },
    });

    await expect(client.fetchTrafficAcquisition('2026-11-30', '2026-11-30', undefined, 1))
      .rejects.toThrow('GA4 report is incomplete');
    expect(reportBodies[0]?.['metrics']).toContainEqual({ name: 'keyEvents' });
    expect(reportBodies[0]?.['orderBys']).toContainEqual({ dimension: { dimensionName: 'date' } });
  });

  it('SearchConsoleClient queries official webmasters/v3 searchAnalytics/query and normalizes organic rows', async () => {
    let capturedUrl = '';
    let capturedRowLimit: unknown;
    const fakeHttp: PlatformHttpClient = {
      async request(req) {
        if (req.url.includes('oauth2.googleapis.com/token')) {
          return jsonResp({ access_token: 'gsc-access-tok', expires_in: 3600 });
        }
        capturedUrl = req.url;
        capturedRowLimit = (JSON.parse(String(req.body)) as Record<string, unknown>)['rowLimit'];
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

    await expect(client.fetchSearchAnalytics('2026-11-30', '2026-11-30', undefined, 1, 1))
      .rejects.toThrow('Search Console exceeded its page limit');
    const gscCheckOk = await client.checkConnection();
    expect(gscCheckOk.ok).toBe(true);
    expect(gscCheckOk.status).toBe('HEALTHY');
    expect(capturedRowLimit).toBe(1);
  });

  it('Ga4DataClient supports checkConnection, fetchTrafficAcquisition, and fetchLandingPages with BigInt micros revenue', async () => {
    const fakeHttp: PlatformHttpClient = {
      async request(req) {
        if (req.url.includes('oauth2.googleapis.com/token')) {
          return jsonResp({ access_token: 'ga4-tok', expires_in: 3600 });
        }
        const body = typeof req.body === 'string' ? (JSON.parse(req.body) as Record<string, unknown>) : {};
        const dims = Array.isArray(body['dimensions'])
          ? (body['dimensions'] as Array<{ name: string }>).map((d) => d.name)
          : [];

        if (dims.length === 0) {
          return jsonResp({ rows: [{ metricValues: [{ value: '12' }] }] });
        }

        if (dims.includes('sessionDefaultChannelGroup')) {
          return jsonResp({
            metadata: { currencyCode: 'BDT' },
            rows: [
              {
                dimensionValues: [
                  { value: '20261130' },
                  { value: 'google' },
                  { value: 'cpc' },
                  { value: 'Brand Search' },
                  { value: 'Paid Search' },
                  { value: 'mobile' },
                ],
                metricValues: [
                  { value: '450' },
                  { value: '390' },
                  { value: '210' },
                  { value: '315' },
                  { value: '0.30' },
                  { value: '162.45' },
                  { value: '1980' },
                  { value: '18' },
                  { value: '145250.50' },
                ],
              },
            ],
          });
        }

        return jsonResp({
          metadata: { currencyCode: 'BDT' },
          rows: [
            {
              dimensionValues: [
                { value: '20261130' },
                { value: '/laptops/asus-vivobook-15' },
                { value: 'google / cpc' },
                { value: 'mobile' },
              ],
              metricValues: [
                { value: '240' },
                { value: '210' },
                { value: '175' },
                { value: '0.2708' },
                { value: '184.20' },
                { value: '11' },
                { value: '88000.00' },
              ],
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
        propertyId: '334455667',
      },
      mode: 'SANDBOX',
      httpClient: fakeHttp,
    });

    const diag = await client.checkConnection();
    expect(diag.ok).toBe(true);
    expect(diag.status).toBe('HEALTHY');

    const traffic = await client.fetchTrafficAcquisition('2026-11-01', '2026-11-30');
    expect(traffic).toHaveLength(1);
    expect(traffic[0]).toMatchObject({
      date: '2026-11-30',
      sessionSource: 'google',
      sessionMedium: 'cpc',
      defaultChannelGroup: 'Paid Search',
      sessions: 450,
      engagedSessions: 315,
      purchaseRevenueMicros: '145250500000',
      currency: 'BDT',
    });

    const pages = await client.fetchLandingPages('2026-11-01', '2026-11-30');
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({
      date: '2026-11-30',
      landingPage: '/laptops/asus-vivobook-15',
      sessions: 240,
      purchaseRevenueMicros: '88000000000',
      currency: 'BDT',
    });
  });
});
