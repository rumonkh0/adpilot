import {
  RunSyncResponseSchema,
  SyncCursorsResponseSchema,
  SyncRunsResponseSchema,
  type RunSyncRequest,
  type RunSyncResponse,
  type SyncCursorsResponse,
  type SyncJobType,
  type SyncRunsResponse,
  type SyncStatusType,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';

export interface SyncRunsListParams {
  connectionId?: string;
  job?: SyncJobType;
  status?: SyncStatusType;
  limit?: number;
  cursor?: string;
}

export const syncApi = {
  runSync: (body: RunSyncRequest): Promise<RunSyncResponse> =>
    apiClient.post('/sync/run', body, RunSyncResponseSchema),

  listRuns: (params: SyncRunsListParams = {}, signal?: AbortSignal): Promise<SyncRunsResponse> =>
    apiClient.get(
      '/sync/runs',
      SyncRunsResponseSchema,
      {
        connectionId: params.connectionId,
        job: params.job,
        status: params.status,
        limit: params.limit ?? 25,
        cursor: params.cursor,
      },
      signal,
    ),

  listCursors: (connectionId?: string, signal?: AbortSignal): Promise<SyncCursorsResponse> =>
    apiClient.get(
      '/sync/cursors',
      SyncCursorsResponseSchema,
      connectionId ? { connectionId } : undefined,
      signal,
    ),
};
