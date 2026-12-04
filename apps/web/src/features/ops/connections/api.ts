import {
  ConnectionDiagnosticSchema,
  ConnectionItemSchema,
  ConnectionsListResponseSchema,
  HealthConnectionsResponseSchema,
  MarketingConnectionDiagnosticSchema,
  MarketingIntegrationItemSchema,
  MarketingIntegrationsListResponseSchema,
  type ConnectionDiagnostic,
  type ConnectionItem,
  type ConnectionsListResponse,
  type CreateConnectionRequest,
  type HealthConnectionsResponse,
  type MarketingConnectionDiagnostic,
  type MarketingIntegrationItem,
  type MarketingIntegrationsListResponse,
  type MarketingProvider,
  type Platform,
  type UpdateConnectionRequest,
  type UpsertMarketingIntegrationRequest,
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

  listMarketing(signal?: AbortSignal): Promise<MarketingIntegrationsListResponse> {
    return apiClient.get(
      '/connections/marketing',
      MarketingIntegrationsListResponseSchema,
      undefined,
      signal,
    );
  },

  upsertMarketing(
    provider: MarketingProvider,
    body: UpsertMarketingIntegrationRequest,
  ): Promise<MarketingIntegrationItem> {
    return apiClient.put(
      `/connections/marketing/${provider.toLowerCase()}`,
      body,
      MarketingIntegrationItemSchema,
    );
  },

  testMarketing(provider: MarketingProvider): Promise<MarketingConnectionDiagnostic> {
    return apiClient.post(
      `/connections/marketing/${provider.toLowerCase()}/test`,
      {},
      MarketingConnectionDiagnosticSchema,
    );
  },
};
