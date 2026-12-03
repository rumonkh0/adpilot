import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { auditApi, type AuditLogListParams } from './api';

export const auditKeys = {
  all: ['ops', 'audit'] as const,
  list: (params: Omit<AuditLogListParams, 'cursor'>) => ['ops', 'audit', 'list', params] as const,
};

export function useAuditLog(params: Omit<AuditLogListParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: auditKeys.list(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      auditApi.list({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
