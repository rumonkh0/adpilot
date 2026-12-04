import { ApiCallLogService } from '../../common/resilience/api-call-log.service';
import { Ga4DataClient } from './ga4.client';
import { SearchConsoleClient } from './gsc.client';
import { DefaultMarketingSourceFactory } from './marketing-source.factory';

describe('DefaultMarketingSourceFactory', () => {
  it('creates GA4 and Search Console sources with optional ApiCallLogService writer', () => {
    const createWriter = jest.fn().mockReturnValue(jest.fn());
    const apiCallLogService = { createWriter } as unknown as ApiCallLogService;
    const factory = new DefaultMarketingSourceFactory(apiCallLogService);

    const ga4 = factory.createGa4Source(
      {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'rtok',
        propertyId: '123456',
      },
      'SANDBOX',
    );
    const gsc = factory.createGscSource(
      {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'rtok',
        siteUrl: 'https://example.com/',
      },
      'LIVE',
    );

    expect(ga4).toBeInstanceOf(Ga4DataClient);
    expect(gsc).toBeInstanceOf(SearchConsoleClient);
    expect(createWriter).toHaveBeenCalledTimes(2);
  });

  it('delegates demo funnel and SEO generation to phase2 mock generators', () => {
    const factory = new DefaultMarketingSourceFactory();

    const funnel = factory.generateDemoFunnelSteps('2026-11-01', '2026-11-03');
    const traffic = factory.generateDemoGa4Traffic('2026-11-01', '2026-11-03');
    const landingPages = factory.generateDemoGa4LandingPages('2026-11-01', '2026-11-03');
    const seo = factory.generateDemoSeoKeywords('2026-11-01', '2026-11-03', ['buy laptop']);

    expect(funnel.length).toBeGreaterThan(0);
    expect(traffic.length).toBeGreaterThan(0);
    expect(landingPages.length).toBeGreaterThan(0);
    expect(seo.length).toBeGreaterThan(0);
  });
});
