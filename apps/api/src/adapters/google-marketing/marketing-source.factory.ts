import { DbMode, FunnelStepInputRow, SeoKeywordInputRow } from '@adpilot/shared';
import { Injectable, Optional } from '@nestjs/common';
import { ApiCallLogService } from '../../common/resilience/api-call-log.service';
import {
  generateDemoFunnelSteps,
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

  createGa4Source(credentials: Ga4SourceCredentials, mode: DbMode): WebAnalyticsSource {
    return new Ga4DataClient({
      credentials,
      mode,
      apiCallLogger: this.apiCallLogService?.createWriter(),
    });
  }

  createGscSource(
    credentials: SearchConsoleSourceCredentials,
    mode: DbMode,
  ): SearchConsoleSource {
    return new SearchConsoleClient({
      credentials,
      mode,
      apiCallLogger: this.apiCallLogService?.createWriter(),
    });
  }

  generateDemoFunnelSteps(from: string, to: string): FunnelStepInputRow[] {
    return generateDemoFunnelSteps(from, to);
  }

  generateDemoSeoKeywords(
    from: string,
    to: string,
    paidKeywords: readonly string[],
  ): SeoKeywordInputRow[] {
    return generateDemoSeoKeywords(from, to, paidKeywords);
  }
}
