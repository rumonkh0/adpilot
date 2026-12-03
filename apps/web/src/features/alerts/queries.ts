import type {
  AlertSeverityType,
  AlertStatusType,
  AlertsResponse,
  Platform,
  UpdateAlertRequest,
} from '@adpilot/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { systemKeys } from '@/core/api';
import { alertsApi } from './api';

export const alertKeys = {
  all: ['alerts'] as const,
  list: (params: {
    status?: AlertStatusType;
    severity?: AlertSeverityType;
    platform?: Platform;
  }) => ['alerts', 'list', params] as const,
};

export function useAlertsList(params: {
  status?: AlertStatusType;
  severity?: AlertSeverityType;
  platform?: Platform;
}) {
  return useInfiniteQuery({
    queryKey: alertKeys.list(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      alertsApi.list({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useDetectAlertsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (range?: { from?: string; to?: string }) =>
      alertsApi.detect(range?.from, range?.to),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: alertKeys.all });
      await queryClient.invalidateQueries({ queryKey: systemKeys.openAlertsBadge });
    },
  });
}

export function useUpdateAlertStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { alertId: string; status: UpdateAlertRequest['status'] }) =>
      alertsApi.updateStatus(input.alertId, { status: input.status }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: alertKeys.all });
      const previous = queryClient.getQueriesData<InfiniteData<AlertsResponse>>({
        queryKey: alertKeys.all,
      });

      for (const [key, data] of previous) {
        if (!data) continue;
        queryClient.setQueryData<InfiniteData<AlertsResponse>>(key, {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            data: page.data.map((item) =>
              item.id === input.alertId ? { ...item, status: input.status } : item,
            ),
          })),
        });
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        for (const [key, data] of ctx.previous) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: alertKeys.all });
      await queryClient.invalidateQueries({ queryKey: systemKeys.openAlertsBadge });
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}
