import {
  DbMode,
  FunnelStepInputRow,
  Ga4LandingPageInputRow,
  Ga4TrafficInputRow,
  SeoKeywordInputRow,
} from '@adpilot/shared';
import { Injectable, Optional } from '@nestjs/common';
import { ApiCallLogService } from '../../common/resilience/api-call-log.service';
import {
  generateDemoFunnelSteps,
  generateDemoGa4LandingPages,
  generateDemoGa4Traffic,
  generateDemoSeoKeywords,
} from '../mock/generator/phase2-mock.generator';
import { Ga4DataClient } from './ga4.client';
import { SearchConsoleClient } from './gsc.client';
import {
  Ga4SourceCredentials,
  MarketingSourceFactory,
  SearchConsoleSource,
  SearchConsoleSourceCredentials,
  WebAnalyticsSource,
} from './marketing-sources';

@Injectable()
export class DefaultMarketingSourceFactory implements MarketingSourceFactory {
  constructor(@Optional() private readonly apiCallLogService?: ApiCallLogService) {}

  createGa4Source(credentials: Ga4SourceCredentials, mode: DbMode, requestId?: string): WebAnalyticsSource {
    return new Ga4DataClient({
      credentials,
      mode,
      apiCallLogger: this.apiCallLogService?.createWriter(requestId),
    });
  }

  createGscSource(
    credentials: SearchConsoleSourceCredentials,
    mode: DbMode,
    requestId?: string,
  ): SearchConsoleSource {
    return new SearchConsoleClient({
      credentials,
      mode,
      apiCallLogger: this.apiCallLogService?.createWriter(requestId),
    });
  }

  generateDemoFunnelSteps(from: string, to: string): FunnelStepInputRow[] {
    return generateDemoFunnelSteps(from, to);
  }

  generateDemoGa4Traffic(
    from: string,
    to: string,
    campaigns?: ReadonlyArray<{ name: string; platform: string }>,
  ): Ga4TrafficInputRow[] {
    return generateDemoGa4Traffic(from, to, campaigns);
  }

  generateDemoGa4LandingPages(from: string, to: string): Ga4LandingPageInputRow[] {
    return generateDemoGa4LandingPages(from, to);
  }

  generateDemoSeoKeywords(
    from: string,
    to: string,
    paidKeywords: readonly string[],
  ): SeoKeywordInputRow[] {
    return generateDemoSeoKeywords(from, to, paidKeywords);
  }
}
