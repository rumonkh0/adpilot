import {
  ConnectionStatus,
  DbMode,
  FunnelStepInputRow,
  Ga4LandingPageInputRow,
  Ga4TrafficInputRow,
  SeoKeywordInputRow,
} from '@adpilot/shared';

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

export interface MarketingCheckResult {
  readonly ok: boolean;
  readonly status: ConnectionStatus;
  readonly externalPropertyId: string;
  readonly grantedScopes: string[];
  readonly tokenExpiresAt: string | null;
  readonly lastError: string | null;
  readonly whatToFix: string[];
}

export interface WebAnalyticsSource {
  checkConnection(propertyIdOverride?: string): Promise<MarketingCheckResult>;
  fetchFunnelSteps(
    from: string,
    to: string,
    propertyIdOverride?: string,
  ): Promise<FunnelStepInputRow[]>;
  fetchTrafficAcquisition(
    from: string,
    to: string,
    propertyIdOverride?: string,
  ): Promise<Ga4TrafficInputRow[]>;
  fetchLandingPages(
    from: string,
    to: string,
    propertyIdOverride?: string,
  ): Promise<Ga4LandingPageInputRow[]>;
}

export interface SearchConsoleSource {
  checkConnection(siteUrlOverride?: string): Promise<MarketingCheckResult>;
  fetchSearchAnalytics(
    from: string,
    to: string,
    siteUrlOverride?: string,
  ): Promise<SeoKeywordInputRow[]>;
}

export interface MarketingSourceFactory {
  createGa4Source(credentials: Ga4SourceCredentials, mode: DbMode, requestId?: string): WebAnalyticsSource;
  createGscSource(
    credentials: SearchConsoleSourceCredentials,
    mode: DbMode,
    requestId?: string,
  ): SearchConsoleSource;
  generateDemoFunnelSteps(from: string, to: string): FunnelStepInputRow[];
  generateDemoGa4Traffic(
    from: string,
    to: string,
    campaigns?: ReadonlyArray<{ name: string; platform: string }>,
  ): Ga4TrafficInputRow[];
  generateDemoGa4LandingPages(from: string, to: string): Ga4LandingPageInputRow[];
  generateDemoSeoKeywords(
    from: string,
    to: string,
    paidKeywords: readonly string[],
  ): SeoKeywordInputRow[];
}

export const MARKETING_SOURCE_FACTORY = Symbol('MARKETING_SOURCE_FACTORY');
