import { z } from 'zod';

export const PlatformSchema = z.enum(['GOOGLE', 'META']);
export type Platform = z.infer<typeof PlatformSchema>;

export const MarketingProviderSchema = z.enum(['GA4', 'GSC']);
export type MarketingProvider = z.infer<typeof MarketingProviderSchema>;

export const OrderStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
  'FAILED',
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const RuntimeModeSchema = z.enum(['demo', 'sandbox', 'live']);
export type RuntimeMode = z.infer<typeof RuntimeModeSchema>;

export const DbModeSchema = z.enum(['DEMO', 'SANDBOX', 'LIVE']);
export type DbMode = z.infer<typeof DbModeSchema>;

export const ConnectionStatusSchema = z.enum([
  'PENDING',
  'HEALTHY',
  'DEGRADED',
  'FAILED',
  'EXPIRED',
]);
export type ConnectionStatus = z.infer<typeof ConnectionStatusSchema>;

export const EntityTypeSchema = z.enum(['ACCOUNT', 'CAMPAIGN', 'AD_GROUP', 'AD', 'KEYWORD']);
export type EntityType = z.infer<typeof EntityTypeSchema>;

export const EntityStatusSchema = z.enum([
  'ACTIVE',
  'PAUSED',
  'REMOVED',
  'ARCHIVED',
  'PENDING_REVIEW',
  'DISAPPROVED',
]);
export type EntityStatus = z.infer<typeof EntityStatusSchema>;

export const BreakdownTypeSchema = z.enum([
  'DEVICE',
  'PLACEMENT',
  'AGE_GENDER',
  'COUNTRY',
  'REGION',
  'HOUR_OF_DAY',
  'DAY_OF_WEEK',
  'HOUR_X_DAY',
  'NETWORK',
]);
export type BreakdownType = z.infer<typeof BreakdownTypeSchema>;

export const DraftKindSchema = z.enum([
  'CAMPAIGN',
  'AD_GROUP',
  'AD',
  'BUDGET_CHANGE',
  'STATUS_CHANGE',
]);
export type DraftKind = z.infer<typeof DraftKindSchema>;

export const DraftStatusSchema = z.enum([
  'DRAFT',
  'VALIDATED',
  'PENDING_APPROVAL',
  'APPROVED',
  'PUBLISHING',
  'PUBLISHED',
  'ACTIVATED',
  'REJECTED',
  'FAILED',
]);
export type DraftStatus = z.infer<typeof DraftStatusSchema>;

export const ErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'AUTH_REQUIRED',
  'PERMISSION_DENIED',
  'NOT_FOUND',
  'VERSION_CONFLICT',
  'INVALID_STATE',
  'GUARDRAIL_BLOCKED',
  'PLATFORM_VALIDATION_FAILED',
  'NOT_SUPPORTED',
  'CURRENCY_MISMATCH',
  'RATE_LIMITED',
  'PLATFORM_ERROR',
  'CONNECTION_UNAVAILABLE',
  'INTERNAL_ERROR',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const MicrosStringSchema = z
  .string()
  .regex(/^-?\d+$/, 'Money micros must be an integer string');

export const SignedMicrosStringSchema = z
  .string()
  .regex(/^-?\d+$/, 'Signed money micros must be an integer string');

export const DecimalStringSchema = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?$/, 'Decimal value must be a numeric string');

export const CurrencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO 4217 uppercase code');

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const CommonAnalyticsQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  platform: PlatformSchema.optional(),
  accountId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  adGroupId: z.string().uuid().optional(),
  compareTo: z.enum(['none', 'previous']).default('previous'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type CommonAnalyticsQuery = z.infer<typeof CommonAnalyticsQuerySchema>;

export const ApiErrorResponseSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  details: z.record(z.unknown()).optional(),
  requestId: z.string(),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  mode: RuntimeModeSchema,
  version: z.string(),
  time: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ─── Sync Contract Schemas (docs/API.md §5) ───

export const SyncJobSchema = z.enum([
  'ACCOUNTS',
  'STRUCTURE',
  'METRICS_DAILY',
  'BREAKDOWNS',
  'SEARCH_TERMS',
  'QUALITY',
]);
export type SyncJobType = z.infer<typeof SyncJobSchema>;

export const SyncStatusSchema = z.enum(['RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED']);
export type SyncStatusType = z.infer<typeof SyncStatusSchema>;

export const RunSyncRequestSchema = z
  .object({
    connectionId: z.string().uuid(),
    jobs: z.array(SyncJobSchema).min(1).optional(),
    from: IsoDateSchema.optional(),
    to: IsoDateSchema.optional(),
  })
  .refine(
    (data) => {
      if (data.from && data.to) {
        return data.from <= data.to;
      }
      return true;
    },
    { message: '"from" must be less than or equal to "to"', path: ['from'] },
  );
export type RunSyncRequest = z.infer<typeof RunSyncRequestSchema>;

export const RunSyncResponseSchema = z.object({
  runIds: z.array(z.string().uuid()),
});
export type RunSyncResponse = z.infer<typeof RunSyncResponseSchema>;

export const SyncRunsQuerySchema = z.object({
  connectionId: z.string().uuid().optional(),
  job: SyncJobSchema.optional(),
  status: SyncStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type SyncRunsQuery = z.infer<typeof SyncRunsQuerySchema>;

export const SyncRunItemSchema = z.object({
  id: z.string().uuid(),
  connectionId: z.string().uuid(),
  platform: PlatformSchema,
  job: SyncJobSchema,
  status: SyncStatusSchema,
  dateFrom: IsoDateSchema.nullable(),
  dateTo: IsoDateSchema.nullable(),
  rowsUpserted: z.number().int(),
  attempts: z.number().int(),
  durationMs: z.number().int().nullable(),
  error: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type SyncRunItem = z.infer<typeof SyncRunItemSchema>;

export const SyncRunsResponseSchema = z.object({
  data: z.array(SyncRunItemSchema),
  nextCursor: z.string().nullable(),
});
export type SyncRunsResponse = z.infer<typeof SyncRunsResponseSchema>;

export const SyncCursorsQuerySchema = z.object({
  connectionId: z.string().uuid().optional(),
});
export type SyncCursorsQuery = z.infer<typeof SyncCursorsQuerySchema>;

export const SyncCursorItemSchema = z.object({
  connectionId: z.string().uuid(),
  job: SyncJobSchema,
  lastSuccessfulDate: IsoDateSchema,
  updatedAt: z.string(),
});
export type SyncCursorItem = z.infer<typeof SyncCursorItemSchema>;

export const SyncCursorsResponseSchema = z.object({
  data: z.array(SyncCursorItemSchema),
});
export type SyncCursorsResponse = z.infer<typeof SyncCursorsResponseSchema>;
