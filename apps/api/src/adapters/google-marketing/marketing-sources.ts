import { DbMode, FunnelStepInputRow, SeoKeywordInputRow } from '@adpilot/shared';

export interface Ga4SourceCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
  readonly propertyId: string;
}

export interface SearchConsoleSourceCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
  readonly siteUrl: string;
}

export interface WebAnalyticsSource {
  fetchFunnelSteps(
    from: string,
    to: string,
    propertyIdOverride?: string,
  ): Promise<FunnelStepInputRow[]>;
}

export interface SearchConsoleSource {
  fetchSearchAnalytics(
    from: string,
    to: string,
    siteUrlOverride?: string,
  ): Promise<SeoKeywordInputRow[]>;
}

export interface MarketingSourceFactory {
  createGa4Source(credentials: Ga4SourceCredentials, mode: DbMode): WebAnalyticsSource;
  createGscSource(
    credentials: SearchConsoleSourceCredentials,
    mode: DbMode,
  ): SearchConsoleSource;
  generateDemoFunnelSteps(from: string, to: string): FunnelStepInputRow[];
  generateDemoSeoKeywords(
    from: string,
    to: string,
    paidKeywords: readonly string[],
  ): SeoKeywordInputRow[];
}

export const MARKETING_SOURCE_FACTORY = Symbol('MARKETING_SOURCE_FACTORY');
