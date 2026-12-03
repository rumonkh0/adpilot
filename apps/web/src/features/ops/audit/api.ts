import {
  AuditLogResponseSchema,
  type AuditLogResponse,
  type AuditOutcomeType,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';

export interface AuditLogListParams {
  actor?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  outcome?: AuditOutcomeType;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export const auditApi = {
  list: (params: AuditLogListParams = {}, signal?: AbortSignal): Promise<AuditLogResponse> =>
    apiClient.get(
      '/audit-log',
      AuditLogResponseSchema,
      {
        actor: params.actor || undefined,
        action: params.action || undefined,
        entityType: params.entityType || undefined,
        entityId: params.entityId || undefined,
        outcome: params.outcome,
        from: params.from || undefined,
        to: params.to || undefined,
        limit: params.limit ?? 50,
        cursor: params.cursor,
      },
      signal,
    ),
};
