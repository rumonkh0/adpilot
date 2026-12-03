import {
  CampaignsAnalyticsResponseSchema,
  DraftDetailSchema,
  DraftSummarySchema,
  KeywordIdeasResponseSchema,
  TargetingSearchResponseSchema,
  type CampaignsAnalyticsResponse,
  type CreateCreativeRequest,
  type CreateDraftRequest,
  type DraftDetail,
  type DraftSummary,
  type KeywordIdeasRequest,
  type KeywordIdeasResponse,
  type Platform,
  type TargetingSearchResponse,
  type UpdateDraftRequest,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';
import {
  CreativeItemSchema,
  CreativesListResponseSchema,
  type CreativeItem,
  type CreativesListResponse,
} from './model';

export const builderApi = {
  createDraft(body: CreateDraftRequest): Promise<DraftSummary> {
    return apiClient.post('/drafts', body, DraftSummarySchema);
  },

  updateDraft(draftId: string, body: UpdateDraftRequest): Promise<DraftDetail> {
    return apiClient.patch(`/drafts/${draftId}`, body, DraftDetailSchema);
  },

  getDraft(draftId: string, signal?: AbortSignal): Promise<DraftDetail> {
    return apiClient.get(`/drafts/${draftId}`, DraftDetailSchema, undefined, signal);
  },

  listCreatives(
    params: { accountId?: string; platform?: Platform; type?: string; cursor?: string },
    signal?: AbortSignal,
  ): Promise<CreativesListResponse> {
    return apiClient.get(
      '/creatives',
      CreativesListResponseSchema,
      {
        accountId: params.accountId,
        platform: params.platform,
        type: params.type,
        cursor: params.cursor,
        limit: 50,
      },
      signal,
    );
  },

  createCreative(body: CreateCreativeRequest): Promise<CreativeItem> {
    return apiClient.post('/creatives', body, CreativeItemSchema);
  },

  searchTargeting(
    params: { accountId: string; q: string; type: 'INTEREST' | 'BEHAVIOR' | 'GEO' },
    signal?: AbortSignal,
  ): Promise<TargetingSearchResponse> {
    return apiClient.get(
      '/discovery/targeting',
      TargetingSearchResponseSchema,
      params,
      signal,
    );
  },

  generateKeywordIdeas(body: KeywordIdeasRequest): Promise<KeywordIdeasResponse> {
    return apiClient.post('/discovery/keyword-ideas', body, KeywordIdeasResponseSchema);
  },

  listParentEntities(
    params: { accountId: string; level: 'campaign' | 'ad_group'; parentId?: string },
    signal?: AbortSignal,
  ): Promise<CampaignsAnalyticsResponse> {
    return apiClient.get(
      '/analytics/campaigns',
      CampaignsAnalyticsResponseSchema,
      {
        accountId: params.accountId,
        level: params.level,
        parentId: params.parentId,
        limit: 100,
      },
      signal,
    );
  },
};
