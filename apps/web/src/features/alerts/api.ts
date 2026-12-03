import {
  AlertItemSchema,
  AlertsResponseSchema,
  type AlertItem,
  type AlertSeverityType,
  type AlertStatusType,
  type AlertsResponse,
  type Platform,
  type UpdateAlertRequest,
} from '@adpilot/shared';
import { z } from 'zod';
import { apiClient } from '@/core/api';

const DetectAlertsResponseSchema = z.object({
  detected: z.number().int(),
});

export const alertsApi = {
  list(
    params: {
      status?: AlertStatusType;
      severity?: AlertSeverityType;
      platform?: Platform;
      cursor?: string;
    },
    signal?: AbortSignal,
  ): Promise<AlertsResponse> {
    return apiClient.get(
      '/alerts',
      AlertsResponseSchema,
      {
        status: params.status,
        severity: params.severity,
        platform: params.platform,
        cursor: params.cursor,
        limit: 50,
      },
      signal,
    );
  },

  detect(from?: string, to?: string): Promise<{ detected: number }> {
    return apiClient.request({
      method: 'POST',
      path: '/alerts/detect',
      query: { from, to },
      body: {},
      schema: DetectAlertsResponseSchema,
    });
  },

  updateStatus(alertId: string, body: UpdateAlertRequest): Promise<AlertItem> {
    return apiClient.patch(`/alerts/${alertId}`, body, AlertItemSchema);
  },
};
