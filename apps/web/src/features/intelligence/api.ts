import {
  AttributionResponseSchema,
  BudgetForecastResponseSchema,
  BudgetSimulatorResponseSchema,
  CohortLtvResponseSchema,
  CrossChannelResponseSchema,
  FunnelResponseSchema,
  Ga4LandingPagesResponseSchema,
  Ga4OverviewResponseSchema,
  IngestOrSyncCountResponseSchema,
  ProductsProfitabilityResponseSchema,
  SeoKeywordsResponseSchema,
  SyncGa4FullResponseSchema,
  type AttributionModel,
  type AttributionResponse,
  type BudgetForecastResponse,
  type BudgetSimulatorRequest,
  type BudgetSimulatorResponse,
  type CohortLtvResponse,
  type CrossChannelResponse,
  type FunnelResponse,
  type Ga4LandingPagesResponse,
  type Ga4OverviewResponse,
  type IngestOrSyncCountResponse,
  type Platform,
  type ProductsProfitabilityResponse,
  type SeoKeywordsResponse,
  type SyncGa4FullRequest,
  type SyncGa4FullResponse,
  type SyncGa4FunnelRequest,
  type SyncGscRequest,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';

export interface FunnelFilterParams {
  from: string;
  to: string;
  source?: string;
  device?: string;
  landingPage?: string;
}

export interface SeoFilterParams {
  from: string;
  to: string;
  q?: string;
  page?: string;
  paidOverlapOnly?: boolean;
  limit?: number;
  cursor?: string;
}

export interface Ga4OverviewFilterParams {
  from: string;
  to: string;
  channelGroup?: string;
  device?: string;
  compareTo?: 'none' | 'previous';
}

export interface Ga4LandingPagesFilterParams {
  from: string;
  to: string;
  q?: string;
  device?: string;
  sourceMedium?: string;
  limit?: number;
  cursor?: string;
}

export const intelligenceApi = {
  getCrossChannel(
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<CrossChannelResponse> {
    return apiClient.get(
      '/analytics/cross-channel',
      CrossChannelResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        accountId: filters.accountId,
      },
      signal,
    );
  },

  simulateBudget(body: BudgetSimulatorRequest): Promise<BudgetSimulatorResponse> {
    return apiClient.post('/analytics/budget-simulator', body, BudgetSimulatorResponseSchema);
  },

  getFunnel(params: FunnelFilterParams, signal?: AbortSignal): Promise<FunnelResponse> {
    return apiClient.get(
      '/analytics/funnel',
      FunnelResponseSchema,
      {
        from: params.from,
        to: params.to,
        source: params.source || undefined,
        device: params.device || undefined,
        landingPage: params.landingPage || undefined,
      },
      signal,
    );
  },

  syncFunnel(body: SyncGa4FunnelRequest): Promise<IngestOrSyncCountResponse> {
    return apiClient.post('/analytics/funnel/sync', body, IngestOrSyncCountResponseSchema);
  },

  syncGa4Full(body: SyncGa4FullRequest): Promise<SyncGa4FullResponse> {
    return apiClient.post('/analytics/ga4/sync', body, SyncGa4FullResponseSchema);
  },

  getGa4Overview(
    params: Ga4OverviewFilterParams,
    signal?: AbortSignal,
  ): Promise<Ga4OverviewResponse> {
    return apiClient.get(
      '/analytics/ga4/overview',
      Ga4OverviewResponseSchema,
      {
        from: params.from,
        to: params.to,
        channelGroup: params.channelGroup || undefined,
        device: params.device || undefined,
        compareTo: params.compareTo ?? 'previous',
      },
      signal,
    );
  },

  getGa4LandingPages(
    params: Ga4LandingPagesFilterParams,
    signal?: AbortSignal,
  ): Promise<Ga4LandingPagesResponse> {
    return apiClient.get(
      '/analytics/ga4/landing-pages',
      Ga4LandingPagesResponseSchema,
      {
        from: params.from,
        to: params.to,
        q: params.q || undefined,
        device: params.device || undefined,
        sourceMedium: params.sourceMedium || undefined,
        limit: params.limit ?? 50,
        cursor: params.cursor,
      },
      signal,
    );
  },

  getSeoKeywords(params: SeoFilterParams, signal?: AbortSignal): Promise<SeoKeywordsResponse> {
    return apiClient.get(
      '/analytics/seo/keywords',
      SeoKeywordsResponseSchema,
      {
        from: params.from,
        to: params.to,
        q: params.q || undefined,
        page: params.page || undefined,
        paidOverlapOnly: params.paidOverlapOnly ?? false,
        limit: params.limit ?? 50,
        cursor: params.cursor,
      },
      signal,
    );
  },

  syncSeo(body: SyncGscRequest): Promise<IngestOrSyncCountResponse> {
    return apiClient.post('/analytics/seo/sync', body, IngestOrSyncCountResponseSchema);
  },

  getAttribution(
    params: {
      from: string;
      to: string;
      platform?: Platform;
      accountId?: string;
      model: AttributionModel;
    },
    signal?: AbortSignal,
  ): Promise<AttributionResponse> {
    return apiClient.get(
      '/analytics/attribution',
      AttributionResponseSchema,
      {
        from: params.from,
        to: params.to,
        platform: params.platform,
        accountId: params.accountId,
        model: params.model,
      },
      signal,
    );
  },

  getBudgetForecast(
    params: { yearMonth?: string; platform?: Platform; accountId?: string },
    signal?: AbortSignal,
  ): Promise<BudgetForecastResponse> {
    return apiClient.get(
      '/analytics/budget-forecast',
      BudgetForecastResponseSchema,
      {
        yearMonth: params.yearMonth || undefined,
        platform: params.platform,
        accountId: params.accountId,
      },
      signal,
    );
  },

  getProductsProfitability(
    params: { from: string; to: string; limit?: number },
    signal?: AbortSignal,
  ): Promise<ProductsProfitabilityResponse> {
    return apiClient.get(
      '/analytics/products-profitability',
      ProductsProfitabilityResponseSchema,
      {
        from: params.from,
        to: params.to,
        limit: params.limit ?? 50,
      },
      signal,
    );
  },

  getCohorts(
    params: { from?: string; to?: string; months?: number },
    signal?: AbortSignal,
  ): Promise<CohortLtvResponse> {
    return apiClient.get(
      '/analytics/cohorts',
      CohortLtvResponseSchema,
      {
        from: params.from,
        to: params.to,
        months: params.months ?? 12,
      },
      signal,
    );
  },
};
