import {
  AnnotationItemSchema,
  OverviewResponseSchema,
  TimeseriesResponseSchema,
  type AnnotationItem,
  type CreateAnnotationRequest,
  type OverviewResponse,
  type TimeseriesResponse,
} from '@adpilot/shared';
import { z } from 'zod';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';

const DeleteAnnotationResponseSchema = z.object({
  deleted: z.literal(true),
});

export const overviewApi = {
  getOverview(filters: GlobalFilters, signal?: AbortSignal): Promise<OverviewResponse> {
    return apiClient.get(
      '/analytics/overview',
      OverviewResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform: filters.platform,
        accountId: filters.accountId,
        compareTo: filters.compareTo,
      },
      signal,
    );
  },

  getTimeseries(
    filters: GlobalFilters,
    groupBy: 'none' | 'platform',
    signal?: AbortSignal,
  ): Promise<TimeseriesResponse> {
    return apiClient.get(
      '/analytics/timeseries',
      TimeseriesResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform: filters.platform,
        accountId: filters.accountId,
        compareTo: filters.compareTo,
        groupBy,
      },
      signal,
    );
  },

  createAnnotation(body: CreateAnnotationRequest): Promise<AnnotationItem> {
    return apiClient.post('/annotations', body, AnnotationItemSchema);
  },

  deleteAnnotation(id: string): Promise<{ deleted: true }> {
    return apiClient.delete(`/annotations/${id}`, DeleteAnnotationResponseSchema);
  },
};
