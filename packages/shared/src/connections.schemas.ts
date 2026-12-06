import { z } from 'zod';
import {
  ConnectionStatusSchema,
  CurrencyCodeSchema,
  DbModeSchema,
  EntityStatusSchema,
  PlatformSchema,
  SyncJobSchema,
  SyncStatusSchema,
} from './schemas';

export const GoogleCredentialsInputSchema = z
  .object({
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
    refreshToken: z.string().min(1),
    developerToken: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    customerId: z.string().min(1),
    loginCustomerId: z.string().min(1).optional(),
  })
  .strict();
export type GoogleCredentialsInput = z.infer<typeof GoogleCredentialsInputSchema>;

export const MetaCredentialsInputSchema = z
  .object({
    appId: z.string().min(1),
    appSecret: z.string().min(1),
    systemUserToken: z.string().min(1),
    adAccountId: z.string().min(1),
    conversionActionType: z.string().min(1).optional(),
  })
  .strict();
export type MetaCredentialsInput = z.infer<typeof MetaCredentialsInputSchema>;

export const CreateConnectionRequestSchema = z.object({
  platform: PlatformSchema,
  label: z.string().min(1).max(120),
  mode: DbModeSchema.default('DEMO'),
  credentials: z.record(z.unknown()).optional(),
});
export type CreateConnectionRequest = z.infer<typeof CreateConnectionRequestSchema>;

export const UpdateConnectionRequestSchema = z.object({
  label: z.string().min(1).max(120).optional(),
  mode: DbModeSchema.optional(),
  status: ConnectionStatusSchema.optional(),
  credentials: z.record(z.unknown()).optional(),
});
export type UpdateConnectionRequest = z.infer<typeof UpdateConnectionRequestSchema>;

export const TestConnectionRequestSchema = z.object({
  connectionId: z.string().uuid().optional(),
});
export type TestConnectionRequest = z.infer<typeof TestConnectionRequestSchema>;

export const AdAccountItemSchema = z.object({
  id: z.string().uuid(),
  connectionId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  name: z.string(),
  currency: CurrencyCodeSchema,
  timezone: z.string(),
  status: EntityStatusSchema,
  managerId: z.string().nullable(),
});
export type AdAccountItem = z.infer<typeof AdAccountItemSchema>;

export const AccountsListResponseSchema = z.object({
  data: z.array(AdAccountItemSchema),
});
export type AccountsListResponse = z.infer<typeof AccountsListResponseSchema>;

export const ConnectionItemSchema = z.object({
  id: z.string().uuid(),
  platform: PlatformSchema,
  label: z.string(),
  mode: DbModeSchema,
  status: ConnectionStatusSchema,
  accessLevel: z.string().nullable(),
  grantedScopes: z.array(z.string()).nullable(),
  lastCheckedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  tokenExpiresAt: z.string().nullable(),
  hasCredentials: z.boolean(),
  accounts: z.array(
    z.object({
      id: z.string().uuid(),
      externalId: z.string(),
      name: z.string(),
      currency: CurrencyCodeSchema,
      timezone: z.string(),
      status: EntityStatusSchema,
    }),
  ),
});
export type ConnectionItem = z.infer<typeof ConnectionItemSchema>;

export const ConnectionsListResponseSchema = z.object({
  data: z.array(ConnectionItemSchema),
});
export type ConnectionsListResponse = z.infer<typeof ConnectionsListResponseSchema>;

export const ConnectionDiagnosticCheckSchema = z.object({
  name: z.string(),
  ok: z.boolean(),
  value: z.string().optional(),
  missing: z.array(z.string()).optional(),
  message: z.string().optional(),
});

export const ConnectionDiagnosticSchema = z.object({
  connectionId: z.string().uuid(),
  platform: PlatformSchema,
  label: z.string(),
  mode: DbModeSchema,
  status: ConnectionStatusSchema,
  checks: z.array(ConnectionDiagnosticCheckSchema),
  lastSync: z
    .object({
      job: SyncJobSchema,
      status: SyncStatusSchema,
      at: z.string(),
      error: z.string().nullable(),
    })
    .nullable(),
  whatToFix: z.array(z.string()),
});
export type ConnectionDiagnostic = z.infer<typeof ConnectionDiagnosticSchema>;

export const HealthConnectionsResponseSchema = z.object({
  overall: z.enum(['HEALTHY', 'DEGRADED', 'FAILED']),
  connections: z.array(ConnectionDiagnosticSchema),
});
export type HealthConnectionsResponse = z.infer<typeof HealthConnectionsResponseSchema>;
