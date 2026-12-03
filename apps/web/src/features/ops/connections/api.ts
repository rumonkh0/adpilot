import {
  ConnectionDiagnosticSchema,
  ConnectionItemSchema,
  ConnectionsListResponseSchema,
  HealthConnectionsResponseSchema,
  type ConnectionDiagnostic,
  type ConnectionItem,
  type ConnectionsListResponse,
  type CreateConnectionRequest,
  type HealthConnectionsResponse,
  type Platform,
  type UpdateConnectionRequest,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';

export const connectionsApi = {
  list(signal?: AbortSignal): Promise<ConnectionsListResponse> {
    return apiClient.get('/connections', ConnectionsListResponseSchema, undefined, signal);
  },

  getHealth(signal?: AbortSignal): Promise<HealthConnectionsResponse> {
    return apiClient.get(
      '/health/connections',
      HealthConnectionsResponseSchema,
      undefined,
      signal,
    );
  },

  testConnection(platform: Platform, connectionId: string): Promise<ConnectionDiagnostic> {
    return apiClient.post(
      `/connections/${platform.toLowerCase()}/test`,
      { connectionId },
      ConnectionDiagnosticSchema,
    );
  },

  create(body: CreateConnectionRequest): Promise<ConnectionItem> {
    return apiClient.post('/connections', body, ConnectionItemSchema);
  },

  update(connectionId: string, body: UpdateConnectionRequest): Promise<ConnectionItem> {
    return apiClient.patch(`/connections/${connectionId}`, body, ConnectionItemSchema);
  },
};
