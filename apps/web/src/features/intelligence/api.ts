import {
  AttributionResponseSchema,
  BudgetSimulatorResponseSchema,
  CrossChannelResponseSchema,
  FunnelResponseSchema,
  IngestOrSyncCountResponseSchema,
  SeoKeywordsResponseSchema,
  type AttributionModel,
  type AttributionResponse,
  type BudgetSimulatorRequest,
  type BudgetSimulatorResponse,
  type CrossChannelResponse,
  type FunnelResponse,
  type IngestOrSyncCountResponse,
  type Platform,
  type SeoKeywordsResponse,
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
};
