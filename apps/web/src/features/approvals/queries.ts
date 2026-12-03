import type {
  ApproveDraftRequest,
  DraftKind,
  DraftStatus,
  PublishDraftRequest,
  RecommendationCategory,
  RejectDraftRequest,
} from '@adpilot/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import { approvalsApi } from './api';

export const approvalKeys = {
  all: ['approvals'] as const,
  drafts: (params: { status?: DraftStatus; kind?: DraftKind; accountId?: string }) =>
    ['approvals', 'drafts', params] as const,
  draftDetail: (id: string) => ['approvals', 'draft', id] as const,
  recommendations: (filters: GlobalFilters, category?: RecommendationCategory) =>
    ['approvals', 'recommendations', filters, category] as const,
};

export function useDraftsList(params: {
  status?: DraftStatus;
  kind?: DraftKind;
  accountId?: string;
}) {
  return useInfiniteQuery({
    queryKey: approvalKeys.drafts(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      approvalsApi.listDrafts({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useDraftDetail(draftId: string) {
  return useQuery({
    queryKey: approvalKeys.draftDetail(draftId),
    queryFn: ({ signal }) => approvalsApi.getDraft(draftId, signal),
    enabled: Boolean(draftId),
  });
}

export function useRecommendations(
  filters: GlobalFilters,
  category?: RecommendationCategory,
) {
  return useQuery({
    queryKey: approvalKeys.recommendations(filters, category),
    queryFn: ({ signal }) => approvalsApi.listRecommendations(filters, category, signal),
    placeholderData: keepPreviousData,
  });
}

function useInvalidateDraft(draftId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: approvalKeys.draftDetail(draftId) });
    await queryClient.invalidateQueries({ queryKey: ['approvals', 'drafts'] });
  };
}

export function useValidateDraftMutation(draftId: string) {
  const invalidate = useInvalidateDraft(draftId);
  return useMutation({
    mutationFn: () => approvalsApi.validateDraft(draftId),
    onSettled: async () => {
      await invalidate();
    },
  });
}

export function useApproveDraftMutation(draftId: string) {
  const invalidate = useInvalidateDraft(draftId);
  return useMutation({
    mutationFn: (body: ApproveDraftRequest) => approvalsApi.approveDraft(draftId, body),
    onSuccess: invalidate,
  });
}

export function useRejectDraftMutation(draftId: string) {
  const invalidate = useInvalidateDraft(draftId);
  return useMutation({
    mutationFn: (body: RejectDraftRequest) => approvalsApi.rejectDraft(draftId, body),
    onSuccess: invalidate,
  });
}

export function usePublishDraftMutation(draftId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PublishDraftRequest) => approvalsApi.publishDraft(draftId, body),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: approvalKeys.draftDetail(draftId) });
      await queryClient.invalidateQueries({ queryKey: ['approvals', 'drafts'] });
      await queryClient.invalidateQueries({ queryKey: ['channels'] });
    },
  });
}

export function useCreateDraftFromRecommendationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      recommendationId: string;
      filters: GlobalFilters;
      category?: RecommendationCategory;
    }) =>
      approvalsApi.createDraftFromRecommendation(
        input.recommendationId,
        input.filters,
        input.category,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['approvals', 'drafts'] });
    },
  });
}
