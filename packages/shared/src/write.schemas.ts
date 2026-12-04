import { z } from 'zod';
import {
  CurrencyCodeSchema,
  DbModeSchema,
  DraftKindSchema,
  DraftStatusSchema,
  EntityStatusSchema,
  IsoDateSchema,
  MicrosStringSchema,
  PlatformSchema,
} from './schemas';

// ─── Drafts & Campaign Write Schemas (docs/API.md §3) ───

export const CreateDraftRequestSchema = z.object({
  accountId: z.string().uuid(),
  kind: DraftKindSchema,
  payload: z.record(z.unknown()),
});
export type CreateDraftRequest = z.infer<typeof CreateDraftRequestSchema>;

export const UpdateDraftRequestSchema = z.object({
  version: z.number().int().min(1),
  payload: z.record(z.unknown()),
});
export type UpdateDraftRequest = z.infer<typeof UpdateDraftRequestSchema>;

export const DraftsQuerySchema = z.object({
  status: DraftStatusSchema.optional(),
  kind: DraftKindSchema.optional(),
  accountId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type DraftsQuery = z.infer<typeof DraftsQuerySchema>;

export const DraftSummarySchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  kind: DraftKindSchema,
  status: DraftStatusSchema,
  version: z.number().int(),
  externalRef: z.string().nullable(),
  createdBy: z.string(),
  createdByUserId: z.string().uuid().nullable().optional(),
  approvedBy: z.string().nullable(),
  approvedByUserId: z.string().uuid().nullable().optional(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DraftSummary = z.infer<typeof DraftSummarySchema>;

export const DraftDetailSchema = DraftSummarySchema.extend({
  payload: z.record(z.unknown()),
  validationResult: z.record(z.unknown()).nullable(),
  guardrailResult: z.record(z.unknown()).nullable(),
  errorMessage: z.string().nullable(),
});
export type DraftDetail = z.infer<typeof DraftDetailSchema>;

export const DraftsListResponseSchema = z.object({
  data: z.array(DraftSummarySchema),
  nextCursor: z.string().nullable(),
});
export type DraftsListResponse = z.infer<typeof DraftsListResponseSchema>;

export const GuardrailCheckItemSchema = z.object({
  rule: z.string(),
  passed: z.boolean(),
  limitMicros: MicrosStringSchema.optional(),
  actualMicros: MicrosStringSchema.optional(),
  limitPct: z.number().optional(),
  actualPct: z.number().optional(),
  note: z.string().optional(),
  message: z.string().optional(),
});
export type GuardrailCheckItem = z.infer<typeof GuardrailCheckItemSchema>;

export const DraftValidateResponseSchema = z.object({
  status: DraftStatusSchema,
  version: z.number().int(),
  valid: z.boolean(),
  errors: z.array(
    z.object({
      path: z.string(),
      code: z.string(),
      message: z.string(),
    }),
  ),
  warnings: z.array(
    z.object({
      path: z.string(),
      code: z.string(),
      message: z.string(),
    }),
  ),
  guardrail: z.object({
    passed: z.boolean(),
    checks: z.array(GuardrailCheckItemSchema),
  }),
});
export type DraftValidateResponse = z.infer<typeof DraftValidateResponseSchema>;

export const ApproveDraftRequestSchema = z.object({
  version: z.number().int().min(1),
  note: z.string().max(500).optional(),
});
export type ApproveDraftRequest = z.infer<typeof ApproveDraftRequestSchema>;

export const RejectDraftRequestSchema = z.object({
  version: z.number().int().min(1),
  reason: z.string().min(1).max(500),
});
export type RejectDraftRequest = z.infer<typeof RejectDraftRequestSchema>;

export const PublishDraftRequestSchema = z.object({
  version: z.number().int().min(1),
});
export type PublishDraftRequest = z.infer<typeof PublishDraftRequestSchema>;

export const PublishDraftResponseSchema = z.object({
  status: z.literal('PUBLISHED'),
  version: z.number().int(),
  externalRef: z.string(),
  campaignId: z.string().uuid().nullable(),
  entityId: z.string().uuid(),
  platformStatus: EntityStatusSchema,
  createdChildren:
    z
      .object({
        adGroups: z.number().int(),
        creatives: z.number().int(),
        ads: z.number().int(),
        keywords: z.number().int(),
        negativeKeywords: z.number().int(),
      })
      .optional(),
});
export type PublishDraftResponse = z.infer<typeof PublishDraftResponseSchema>;

export const ActivateCampaignRequestSchema = z.object({
  confirm: z.boolean(),
  reason: z.string().min(1).max(500).optional(),
});
export type ActivateCampaignRequest = z.infer<typeof ActivateCampaignRequestSchema>;

export const UpdateEntityStatusRequestSchema = z.object({
  status: z.enum(['PAUSED', 'ACTIVE', 'REMOVED']),
  confirm: z.boolean().optional(),
  reason: z.string().min(1).max(500).optional(),
});
export type UpdateEntityStatusRequest = z.infer<typeof UpdateEntityStatusRequestSchema>;

export const UpdateCampaignBudgetRequestSchema = z
  .object({
    dailyBudgetMicros: MicrosStringSchema.optional(),
    lifetimeBudgetMicros: MicrosStringSchema.optional(),
    currency: CurrencyCodeSchema,
    reason: z.string().min(1).max(500).optional(),
  })
  .refine(
    (d) => d.dailyBudgetMicros !== undefined || d.lifetimeBudgetMicros !== undefined,
    { message: 'At least one of dailyBudgetMicros or lifetimeBudgetMicros is required.' },
  );
export type UpdateCampaignBudgetRequest = z.infer<typeof UpdateCampaignBudgetRequestSchema>;

export const BiddingStrategySchema = z.enum([
  'MAXIMIZE_CONVERSIONS',
  'TARGET_CPA',
  'MAXIMIZE_CONVERSION_VALUE',
  'TARGET_ROAS',
  'MANUAL_CPC',
  'MAXIMIZE_CLICKS',
  'LOWEST_COST_WITHOUT_CAP',
  'LOWEST_COST_WITH_BID_CAP',
  'COST_CAP',
]);
export type BiddingStrategyType = z.infer<typeof BiddingStrategySchema>;

export const UpdateCampaignBiddingRequestSchema = z.object({
  strategy: BiddingStrategySchema,
  targetCpaMicros: MicrosStringSchema.optional(),
  targetRoas: z.number().min(0.1).max(100).optional(),
  currency: CurrencyCodeSchema.optional(),
  reason: z.string().min(1).max(500).optional(),
});
export type UpdateCampaignBiddingRequest = z.infer<typeof UpdateCampaignBiddingRequestSchema>;

export const UpdateAdGroupBudgetRequestSchema = z
  .object({
    dailyBudgetMicros: MicrosStringSchema.optional(),
    lifetimeBudgetMicros: MicrosStringSchema.optional(),
    bidAmountMicros: MicrosStringSchema.optional(),
    bidStrategy: z.enum(['LOWEST_COST_WITHOUT_CAP', 'LOWEST_COST_WITH_BID_CAP', 'COST_CAP']).optional(),
    currency: CurrencyCodeSchema,
    reason: z.string().min(1).max(500).optional(),
  })
  .refine(
    (d) =>
      d.dailyBudgetMicros !== undefined ||
      d.lifetimeBudgetMicros !== undefined ||
      d.bidAmountMicros !== undefined,
    { message: 'At least one of dailyBudgetMicros, lifetimeBudgetMicros, or bidAmountMicros is required.' },
  );
export type UpdateAdGroupBudgetRequest = z.infer<typeof UpdateAdGroupBudgetRequestSchema>;

export const UpdateAdGroupTargetingRequestSchema = z.object({
  targeting: z.record(z.unknown()),
  reason: z.string().min(1).max(500).optional(),
});
export type UpdateAdGroupTargetingRequest = z.infer<typeof UpdateAdGroupTargetingRequestSchema>;

export const CreateCreativeRequestSchema = z.object({
  accountId: z.string().uuid(),
  type: z.enum([
    'RSA',
    'PMAX_ASSET_GROUP',
    'IMAGE',
    'VIDEO',
    'CAROUSEL',
    'YOUTUBE_VIDEO',
    'SHOPPING_PRODUCT',
    'DYNAMIC_CATALOG',
    'RESPONSIVE_DISPLAY',
  ]),
  name: z.string().min(1).max(200),
  headline: z.string().nullable().optional(),
  body: z.string().nullable().optional(),
  callToAction: z.string().nullable().optional(),
  landingUrl: z.string().url().nullable().optional(),
  mediaUrl: z.string().url().nullable().optional(),
  thumbnailUrl: z.string().url().nullable().optional(),
  assets: z.array(z.record(z.unknown())).nullable().optional(),
});
export type CreateCreativeRequest = z.infer<typeof CreateCreativeRequestSchema>;

export const CreativesListQuerySchema = z.object({
  accountId: z.string().uuid().optional(),
  platform: PlatformSchema.optional(),
  type: z
    .enum([
      'RSA',
      'PMAX_ASSET_GROUP',
      'IMAGE',
      'VIDEO',
      'CAROUSEL',
      'YOUTUBE_VIDEO',
      'SHOPPING_PRODUCT',
      'DYNAMIC_CATALOG',
      'RESPONSIVE_DISPLAY',
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type CreativesListQuery = z.infer<typeof CreativesListQuerySchema>;

export const AddKeywordsRequestSchema = z.object({
  keywords: z
    .array(
      z.object({
        text: z.string().min(1).max(120),
        matchType: z.enum(['EXACT', 'PHRASE', 'BROAD']),
      }),
    )
    .min(1)
    .max(50),
  reason: z.string().max(500).optional(),
});
export type AddKeywordsRequest = z.infer<typeof AddKeywordsRequestSchema>;

export const AddNegativeKeywordsRequestSchema = z.object({
  keywords: z
    .array(
      z.object({
        text: z.string().min(1).max(120),
        matchType: z.enum(['EXACT', 'PHRASE', 'BROAD']),
      }),
    )
    .min(1)
    .max(50),
  source: z.enum(['manual', 'search_term_report']).default('manual'),
});
export type AddNegativeKeywordsRequest = z.infer<typeof AddNegativeKeywordsRequestSchema>;

// ─── Guardrails Schemas (docs/API.md §6.4) ───

export const GuardrailScopeSchema = z.enum(['GLOBAL', 'PLATFORM', 'ACCOUNT']);
export type GuardrailScopeType = z.infer<typeof GuardrailScopeSchema>;

export const GuardrailPolicyItemSchema = z.object({
  id: z.string().uuid(),
  scope: GuardrailScopeSchema,
  platform: PlatformSchema.nullable(),
  accountId: z.string().uuid().nullable(),
  currency: CurrencyCodeSchema,
  maxDailyBudgetMicros: MicrosStringSchema,
  maxLifetimeBudgetMicros: MicrosStringSchema.nullable().optional(),
  maxChangePct: z.number().int(),
  requireApproval: z.boolean(),
  requireActivateConfirm: z.boolean(),
  enabled: z.boolean(),
  updatedAt: z.string(),
});
export type GuardrailPolicyItem = z.infer<typeof GuardrailPolicyItemSchema>;

export const GuardrailsListResponseSchema = z.object({
  data: z.array(GuardrailPolicyItemSchema),
});
export type GuardrailsListResponse = z.infer<typeof GuardrailsListResponseSchema>;

export const CreateGuardrailPolicyRequestSchema = z.object({
  scope: GuardrailScopeSchema,
  platform: PlatformSchema.nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  currency: CurrencyCodeSchema.default('USD'),
  maxDailyBudgetMicros: MicrosStringSchema,
  maxLifetimeBudgetMicros: MicrosStringSchema.nullable().optional(),
  maxChangePct: z.number().int().min(1).max(500).default(20),
  requireApproval: z.boolean().default(true),
  requireActivateConfirm: z.boolean().default(true),
  enabled: z.boolean().default(true),
});
export type CreateGuardrailPolicyRequest = z.infer<typeof CreateGuardrailPolicyRequestSchema>;

export const UpdateGuardrailPolicyRequestSchema = z.object({
  currency: CurrencyCodeSchema,
  maxDailyBudgetMicros: MicrosStringSchema,
  maxLifetimeBudgetMicros: MicrosStringSchema.nullable().optional(),
  maxChangePct: z.number().int().min(1).max(500),
  requireApproval: z.boolean(),
  requireActivateConfirm: z.boolean(),
  enabled: z.boolean(),
});
export type UpdateGuardrailPolicyRequest = z.infer<typeof UpdateGuardrailPolicyRequestSchema>;

// ─── Audit Log Schemas (docs/API.md §6.3) ───

export const AuditOutcomeSchema = z.enum(['SUCCESS', 'BLOCKED', 'FAILED']);
export type AuditOutcomeType = z.infer<typeof AuditOutcomeSchema>;

export const AuditLogQuerySchema = z.object({
  actor: z.string().optional(),
  action: z.string().optional(),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  outcome: AuditOutcomeSchema.optional(),
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogItemSchema = z.object({
  id: z.string().uuid(),
  occurredAt: z.string(),
  requestId: z.string(),
  actor: z.string(),
  actorUserId: z.string().uuid().nullable().optional(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  platform: PlatformSchema.nullable(),
  mode: DbModeSchema,
  outcome: AuditOutcomeSchema,
  reason: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  draftId: z.string().nullable(),
});
export type AuditLogItem = z.infer<typeof AuditLogItemSchema>;

export const AuditLogResponseSchema = z.object({
  data: z.array(AuditLogItemSchema),
  nextCursor: z.string().nullable(),
});
export type AuditLogResponse = z.infer<typeof AuditLogResponseSchema>;

// Keep EntityStatusSchema referenced cleanly
export type EntityStatusValue = z.infer<typeof EntityStatusSchema>;
