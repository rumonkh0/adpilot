import {
  CreateDraftFromRecommendationResponseSchema,
  DraftDetailSchema,
  DraftsListResponseSchema,
  DraftValidateResponseSchema,
  PublishDraftResponseSchema,
  RecommendationsResponseSchema,
  type ApproveDraftRequest,
  type CreateDraftFromRecommendationResponse,
  type DraftDetail,
  type DraftKind,
  type DraftsListResponse,
  type DraftStatus,
  type DraftValidateResponse,
  type PublishDraftRequest,
  type PublishDraftResponse,
  type RecommendationCategory,
  type RecommendationsResponse,
  type RejectDraftRequest,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';

export const approvalsApi = {
  listDrafts(
    params: {
      status?: DraftStatus;
      kind?: DraftKind;
      accountId?: string;
      cursor?: string;
      limit?: number;
    },
    signal?: AbortSignal,
  ): Promise<DraftsListResponse> {
    return apiClient.get(
      '/drafts',
      DraftsListResponseSchema,
      {
        status: params.status,
        kind: params.kind,
        accountId: params.accountId,
        cursor: params.cursor,
        limit: params.limit ?? 50,
      },
      signal,
    );
  },

  getDraft(draftId: string, signal?: AbortSignal): Promise<DraftDetail> {
    return apiClient.get(`/drafts/${draftId}`, DraftDetailSchema, undefined, signal);
  },

  validateDraft(draftId: string): Promise<DraftValidateResponse> {
    return apiClient.post(`/drafts/${draftId}/validate`, {}, DraftValidateResponseSchema);
  },

  approveDraft(draftId: string, body: ApproveDraftRequest): Promise<DraftDetail> {
    return apiClient.post(`/drafts/${draftId}/approve`, body, DraftDetailSchema);
  },

  rejectDraft(draftId: string, body: RejectDraftRequest): Promise<DraftDetail> {
    return apiClient.post(`/drafts/${draftId}/reject`, body, DraftDetailSchema);
  },

  publishDraft(draftId: string, body: PublishDraftRequest): Promise<PublishDraftResponse> {
    return apiClient.post(`/drafts/${draftId}/publish`, body, PublishDraftResponseSchema);
  },

  listRecommendations(
    filters: GlobalFilters,
    category?: RecommendationCategory,
    signal?: AbortSignal,
  ): Promise<RecommendationsResponse> {
    return apiClient.get(
      '/ai/recommendations',
      RecommendationsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform: filters.platform,
        accountId: filters.accountId,
        category,
      },
      signal,
    );
  },

  createDraftFromRecommendation(
    recommendationId: string,
    filters: GlobalFilters,
    category?: RecommendationCategory,
  ): Promise<CreateDraftFromRecommendationResponse> {
    return apiClient.request({
      method: 'POST',
      path: `/ai/recommendations/${recommendationId}/create-draft`,
      query: {
        from: filters.from,
        to: filters.to,
        platform: filters.platform,
        accountId: filters.accountId,
        category,
      },
      body: {},
      schema: CreateDraftFromRecommendationResponseSchema,
    });
  },
};
