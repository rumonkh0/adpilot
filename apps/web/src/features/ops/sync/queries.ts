import type { RunSyncRequest } from '@adpilot/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { systemKeys } from '@/core/api';
import { connectionKeys } from '../connections/queries';
import { syncApi, type SyncRunsListParams } from './api';

export const syncKeys = {
  all: ['ops', 'sync'] as const,
  runs: (params: Omit<SyncRunsListParams, 'cursor'>) => ['ops', 'sync', 'runs', params] as const,
  cursors: (connectionId?: string) => ['ops', 'sync', 'cursors', connectionId ?? 'ALL'] as const,
};

export function useSyncRuns(params: Omit<SyncRunsListParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: syncKeys.runs(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      syncApi.listRuns({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      const hasRunning = query.state.data?.pages.some((p) =>
        p.data.some((r) => r.status === 'RUNNING'),
      );
      return hasRunning ? 3000 : false;
    },
  });
}

export function useSyncCursors(connectionId?: string) {
  return useQuery({
    queryKey: syncKeys.cursors(connectionId),
    queryFn: ({ signal }) => syncApi.listCursors(connectionId, signal),
  });
}

export function useRunSyncMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RunSyncRequest) => syncApi.runSync(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: syncKeys.all }),
        queryClient.invalidateQueries({ queryKey: connectionKeys.all }),
        queryClient.invalidateQueries({ queryKey: systemKeys.accounts }),
        queryClient.invalidateQueries({ queryKey: ['overview'] }),
        queryClient.invalidateQueries({ queryKey: ['campaigns'] }),
      ]);
    },
  });
}
