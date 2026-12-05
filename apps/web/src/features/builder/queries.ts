import type {
  CreateCreativeRequest,
  CreateDraftRequest,
  KeywordIdeasRequest,
  Platform,
  UpdateDraftRequest,
  UploadMediaRequest,
} from '@adpilot/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { builderApi } from './api';

export const builderKeys = {
  creatives: (params: { accountId?: string; platform?: Platform; type?: string }) =>
    ['builder', 'creatives', params] as const,
  targeting: (accountId: string, q: string, type: 'INTEREST' | 'BEHAVIOR' | 'GEO') =>
    ['builder', 'targeting', accountId, q, type] as const,
  parents: (accountId: string, level: 'campaign' | 'ad_group', parentId?: string) =>
    ['builder', 'parents', accountId, level, parentId] as const,
  media: (accountId: string, kind?: 'IMAGE' | 'VIDEO') =>
    ['builder', 'media', accountId, kind] as const,
  trackers: (accountId: string) => ['builder', 'trackers', accountId] as const,
  audiences: (accountId: string) => ['builder', 'audiences', accountId] as const,
  catalogs: (accountId: string) => ['builder', 'catalogs', accountId] as const,
  pages: (accountId: string) => ['builder', 'pages', accountId] as const,
  draft: (id: string) => ['approvals', 'draft', id] as const,
};

export function useCreativesLibrary(params: {
  accountId?: string;
  platform?: Platform;
  type?: string;
}) {
  return useInfiniteQuery({
    queryKey: builderKeys.creatives(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      builderApi.listCreatives({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useBuilderDraft(draftId?: string) {
  return useQuery({
    queryKey: builderKeys.draft(draftId ?? ''),
    queryFn: ({ signal }) => builderApi.getDraft(draftId!, signal),
    enabled: Boolean(draftId),
  });
}

export function useParentEntities(
  accountId: string,
  level: 'campaign' | 'ad_group',
  parentId?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: builderKeys.parents(accountId, level, parentId),
    queryFn: ({ signal }) =>
      builderApi.listParentEntities({ accountId, level, parentId }, signal),
    enabled: Boolean(accountId) && enabled,
  });
}

export function useTargetingSearch(
  accountId: string,
  q: string,
  type: 'INTEREST' | 'BEHAVIOR' | 'GEO',
) {
  return useQuery({
    queryKey: builderKeys.targeting(accountId, q, type),
    queryFn: ({ signal }) => builderApi.searchTargeting({ accountId, q, type }, signal),
    enabled: Boolean(accountId) && q.trim().length >= 2,
    staleTime: 5 * 60_000,
  });
}

export function useKeywordIdeasMutation() {
  return useMutation({
    mutationFn: (body: KeywordIdeasRequest) => builderApi.generateKeywordIdeas(body),
  });
}

export function useCreateCreativeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCreativeRequest) => builderApi.createCreative(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['builder', 'creatives'] });
    },
  });
}

export function useCreateDraftMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDraftRequest) => builderApi.createDraft(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['approvals', 'drafts'] });
    },
  });
}

export function useUpdateDraftMutation(draftId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateDraftRequest) => builderApi.updateDraft(draftId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: builderKeys.draft(draftId) });
      await queryClient.invalidateQueries({ queryKey: ['approvals', 'drafts'] });
    },
  });
}

export function useBuilderMedia(accountId: string, kind?: 'IMAGE' | 'VIDEO') {
  return useQuery({
    queryKey: builderKeys.media(accountId, kind),
    queryFn: ({ signal }) => builderApi.listMedia({ accountId, kind }, signal),
    enabled: Boolean(accountId),
  });
}

export function useUploadMediaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UploadMediaRequest) => builderApi.uploadMedia(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['builder', 'media'] });
    },
  });
}

export function useBuilderTrackers(accountId: string) {
  return useQuery({
    queryKey: builderKeys.trackers(accountId),
    queryFn: ({ signal }) => builderApi.listTrackers(accountId, signal),
    enabled: Boolean(accountId),
  });
}

export function useBuilderAudiences(accountId: string) {
  return useQuery({
    queryKey: builderKeys.audiences(accountId),
    queryFn: ({ signal }) => builderApi.listAudiences(accountId, signal),
    enabled: Boolean(accountId),
  });
}

export function useBuilderCatalogs(accountId: string, enabled = true) {
  return useQuery({
    queryKey: builderKeys.catalogs(accountId),
    queryFn: ({ signal }) => builderApi.listCatalogs(accountId, signal),
    enabled: Boolean(accountId) && enabled,
  });
}

export function usePromotablePages(accountId: string, enabled = true) {
  return useQuery({
    queryKey: builderKeys.pages(accountId),
    queryFn: ({ signal }) => builderApi.listPromotablePages(accountId, signal),
    enabled: Boolean(accountId) && enabled,
  });
}
