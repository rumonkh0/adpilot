import { z } from 'zod';
import {
  CurrencyCodeSchema,
  EntityTypeSchema,
  IsoDateSchema,
  MicrosStringSchema,
  PlatformSchema,
  SignedMicrosStringSchema,
} from './schemas';
import { GuardrailScopeSchema } from './write.schemas';

// ─── 1. Budgets, VAT & Forecast Schemas (M4-3) ───

export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Year-month must be in YYYY-MM format');

export const BudgetPlanItemSchema = z.object({
  id: z.string().uuid(),
  yearMonth: YearMonthSchema,
  platform: PlatformSchema.nullable(),
  accountId: z.string().uuid().nullable(),
  currency: CurrencyCodeSchema,
  monthlyBudgetMicros: MicrosStringSchema,
  targetMarginPct: z.number().nullable(),
  vatTaxPct: z.number(),
  defaultShippingCostMicros: MicrosStringSchema,
  paymentGatewayFeePct: z.number(),
  updatedAt: z.string(),
});
export type BudgetPlanItem = z.infer<typeof BudgetPlanItemSchema>;

export const BudgetsListResponseSchema = z.object({
  workspaceCurrency: CurrencyCodeSchema,
  data: z.array(BudgetPlanItemSchema),
});
export type BudgetsListResponse = z.infer<typeof BudgetsListResponseSchema>;

export const UpsertBudgetPlanRequestSchema = z.object({
  yearMonth: YearMonthSchema,
  platform: PlatformSchema.nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  currency: CurrencyCodeSchema.default('USD'),
  monthlyBudgetMicros: MicrosStringSchema.refine((v) => BigInt(v) > 0n, {
    message: 'monthlyBudgetMicros must be positive',
  }),
  targetMarginPct: z.number().min(0).max(100).nullable().optional(),
  vatTaxPct: z.number().min(0).max(100).default(0),
  defaultShippingCostMicros: MicrosStringSchema.default('0'),
  paymentGatewayFeePct: z.number().min(0).max(100).default(0),
});
export type UpsertBudgetPlanRequest = z.infer<typeof UpsertBudgetPlanRequestSchema>;

export const BudgetForecastQuerySchema = z.object({
  yearMonth: YearMonthSchema.optional(),
  platform: PlatformSchema.optional(),
  accountId: z.string().uuid().optional(),
});
export type BudgetForecastQuery = z.infer<typeof BudgetForecastQuerySchema>;

export const MovingAveragesWindowSchema = z.object({
  windowDays: z.number().int(),
  avgDailySpendMicros: MicrosStringSchema,
  avgDailyRevenueMicros: MicrosStringSchema,
  avgTrueRoas: z.number(),
});
export type MovingAveragesWindow = z.infer<typeof MovingAveragesWindowSchema>;

export const BudgetForecastResponseSchema = z.object({
  yearMonth: YearMonthSchema,
  currency: CurrencyCodeSchema,
  daysInMonth: z.number().int(),
  elapsedDays: z.number().int(),
  remainingDays: z.number().int(),
  monthlyBudgetMicros: MicrosStringSchema,
  vatTaxPct: z.number(),
  spentToDateMicros: MicrosStringSchema,
  spentWithVatToDateMicros: MicrosStringSchema,
  expectedToDateMicros: MicrosStringSchema,
  pacingRatio: z.number(),
  pacingStatus: z.enum(['UNDER', 'ON_TRACK', 'OVER']),
  projectedMonthEndSpendMicros: MicrosStringSchema,
  projectedMonthEndSpendWithVatMicros: MicrosStringSchema,
  projectedMonthEndRevenueMicros: MicrosStringSchema,
  movingAverages: z.array(MovingAveragesWindowSchema),
});
export type BudgetForecastResponse = z.infer<typeof BudgetForecastResponseSchema>;

// ─── 2. SKU Ad Profitability & Cohort LTV Schemas (M4-3) ───

export const ProductProfitabilityQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ProductProfitabilityQuery = z.infer<typeof ProductProfitabilityQuerySchema>;

export const ProductProfitabilityItemSchema = z.object({
  productId: z.string().uuid().nullable(),
  sku: z.string(),
  name: z.string(),
  currency: CurrencyCodeSchema,
  stockQuantity: z.number().int(),
  unitsSold: z.number().int(),
  netRevenueMicros: MicrosStringSchema,
  cogsMicros: MicrosStringSchema,
  directAdSpendMicros: MicrosStringSchema,
  grossProfitMicros: SignedMicrosStringSchema,
  netProfitAfterAdsMicros: SignedMicrosStringSchema,
  activeAdsCount: z.number().int(),
});
export type ProductProfitabilityItem = z.infer<typeof ProductProfitabilityItemSchema>;

export const ProductsProfitabilityResponseSchema = z.object({
  period: z.object({ from: IsoDateSchema, to: IsoDateSchema }),
  currency: CurrencyCodeSchema,
  data: z.array(ProductProfitabilityItemSchema),
});
export type ProductsProfitabilityResponse = z.infer<typeof ProductsProfitabilityResponseSchema>;

export const CohortRetentionRowSchema = z.object({
  cohortMonth: YearMonthSchema,
  customersCount: z.number().int(),
  newOrdersCount: z.number().int(),
  repeatOrdersCount: z.number().int(),
  repeatRatePct: z.number(),
  cumulativeNetRevenueMicros: MicrosStringSchema,
  cumulativeGrossProfitMicros: SignedMicrosStringSchema,
  ltvGrossProfitMicros: SignedMicrosStringSchema,
  revenueByMonthOffset: z.record(MicrosStringSchema),
});
export type CohortRetentionRow = z.infer<typeof CohortRetentionRowSchema>;

export const CohortLtvQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  months: z.coerce.number().int().min(1).max(24).default(12),
});
export type CohortLtvQuery = z.infer<typeof CohortLtvQuerySchema>;

export const CohortLtvResponseSchema = z.object({
  currency: CurrencyCodeSchema,
  summary: z.object({
    totalCustomers: z.number().int(),
    newCustomerOrderSharePct: z.number(),
    repeatCustomerRatePct: z.number(),
    averageLtvGrossProfitMicros: SignedMicrosStringSchema,
    blendedNcacMicros: MicrosStringSchema,
    ltvToCacRatio: z.number().nullable(),
    estimatedPaybackDays: z.number().nullable(),
  }),
  cohorts: z.array(CohortRetentionRowSchema),
});
export type CohortLtvResponse = z.infer<typeof CohortLtvResponseSchema>;

// ─── 3. Tracking & Feed Health Diagnostics Schemas (M4-4) ───

export const TrackingHealthQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  accountId: z.string().uuid().optional(),
});
export type TrackingHealthQuery = z.infer<typeof TrackingHealthQuerySchema>;

export const FeedHealthSnapshotItemSchema = z.object({
  id: z.string().uuid(),
  date: IsoDateSchema,
  platform: PlatformSchema,
  accountId: z.string().uuid(),
  catalogExternalId: z.string(),
  name: z.string(),
  totalItems: z.number().int(),
  approvedItems: z.number().int(),
  disapprovedItems: z.number().int(),
  approvalPct: z.number(),
  emqScore: z.number().nullable(),
  capiDedupRatePct: z.number().nullable(),
  issues: z.array(z.record(z.unknown())).nullable(),
  syncedAt: z.string(),
});
export type FeedHealthSnapshotItem = z.infer<typeof FeedHealthSnapshotItemSchema>;

export const SyncTrackingHealthResponseSchema = z.object({
  snapshotsUpserted: z.number().int(),
  snapshots: z.array(FeedHealthSnapshotItemSchema),
});
export type SyncTrackingHealthResponse = z.infer<typeof SyncTrackingHealthResponseSchema>;

export const TrackingHealthResponseSchema = z.object({
  period: z.object({ from: IsoDateSchema, to: IsoDateSchema }),
  currency: CurrencyCodeSchema,
  gtmReconciliation: z.object({
    ga4Purchases: z.number(),
    firstPartyValidOrders: z.number().int(),
    ga4ToOrdersRatio: z.number().nullable(),
    healthy: z.boolean(),
    status: z.enum(['HEALTHY', 'TAG_MISMATCH', 'NO_GA4_DATA']),
  }),
  pixelAndCapi: z.object({
    platformReportedConversions: z.number(),
    firstPartyValidOrders: z.number().int(),
    platformToOrdersRatio: z.number().nullable(),
    metaEmqScore: z.number().nullable(),
    capiDedupRatePct: z.number().nullable(),
    capiEventsSent: z.number().int(),
  }),
  feedHealth: z.object({
    totalItems: z.number().int(),
    approvedItems: z.number().int(),
    disapprovedItems: z.number().int(),
    approvalPct: z.number(),
    snapshots: z.array(FeedHealthSnapshotItemSchema),
  }),
  outOfStockActiveAds: z.object({
    count: z.number().int(),
    dailySpendMicros: MicrosStringSchema,
    items: z.array(
      z.object({
        adId: z.string().uuid(),
        adName: z.string(),
        platform: PlatformSchema,
        sku: z.string(),
        productName: z.string(),
        stockQuantity: z.number().int(),
      }),
    ),
  }),
  tokenHealth: z.array(
    z.object({
      connectionId: z.string().uuid(),
      platform: PlatformSchema,
      label: z.string(),
      status: z.string(),
      tokenExpiresAt: z.string().nullable(),
      daysUntilExpiry: z.number().int().nullable(),
    }),
  ),
});
export type TrackingHealthResponse = z.infer<typeof TrackingHealthResponseSchema>;

// ─── 4. Guarded Agentic AI Schemas (M4-5) ───

export const AgentExecutionModeSchema = z.enum([
  'OFF',
  'SHADOW',
  'APPROVAL_REQUIRED',
  'AUTO_SAFE',
]);
export type AgentExecutionModeType = z.infer<typeof AgentExecutionModeSchema>;

export const AutonomyTierSchema = z.enum(['TIER_A_AUTO', 'TIER_B_APPROVAL', 'TIER_C_ALERT']);
export type AutonomyTierType = z.infer<typeof AutonomyTierSchema>;

export const ProposalStatusSchema = z.enum([
  'SHADOW_LOGGED',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'AUTO_EXECUTED',
  'BLOCKED',
  'EXPIRED',
]);
export type ProposalStatusType = z.infer<typeof ProposalStatusSchema>;

export const OutcomeEvalStatusSchema = z.enum(['PENDING', 'IMPROVED', 'NEUTRAL', 'DEGRADED']);
export type OutcomeEvalStatusType = z.infer<typeof OutcomeEvalStatusSchema>;

export const ProposalRiskLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type ProposalRiskLevel = z.infer<typeof ProposalRiskLevelSchema>;

export const AgentRuleConfigSchema = z.object({
  id: z.string().uuid(),
  scope: GuardrailScopeSchema,
  accountId: z.string().uuid().nullable(),
  killSwitch: z.boolean(),
  executionMode: AgentExecutionModeSchema,
  workspaceDailySpendCapMicros: MicrosStringSchema,
  currency: CurrencyCodeSchema,
  minCampaignAgeDays: z.number().int(),
  minClicksForDecision: z.number().int(),
  minConversionsForScale: z.number().int(),
  attributionLagHoldoutDays: z.number().int(),
  actionCooldownHours: z.number().int(),
  updatedAt: z.string(),
});
export type AgentRuleConfigDto = z.infer<typeof AgentRuleConfigSchema>;

export const UpdateAgentRuleConfigRequestSchema = z.object({
  accountId: z.string().uuid().nullable().optional(),
  executionMode: AgentExecutionModeSchema.optional(),
  workspaceDailySpendCapMicros: MicrosStringSchema.refine((v) => BigInt(v) > 0n, {
    message: 'workspaceDailySpendCapMicros must be positive',
  }).optional(),
  currency: CurrencyCodeSchema.optional(),
  minCampaignAgeDays: z.number().int().min(0).max(90).optional(),
  minClicksForDecision: z.number().int().min(0).max(10000).optional(),
  minConversionsForScale: z.number().int().min(0).max(1000).optional(),
  attributionLagHoldoutDays: z.number().int().min(0).max(14).optional(),
  actionCooldownHours: z.number().int().min(0).max(720).optional(),
});
export type UpdateAgentRuleConfigRequest = z.infer<typeof UpdateAgentRuleConfigRequestSchema>;

export const KillSwitchRequestSchema = z.object({
  killSwitch: z.boolean(),
  reason: z.string().min(1).max(500).optional(),
});
export type KillSwitchRequest = z.infer<typeof KillSwitchRequestSchema>;

export const TriggerAgentRunRequestSchema = z.object({
  trigger: z.enum(['HOURLY_STOCK', 'FULL_ANALYSIS', 'MANUAL']).default('FULL_ANALYSIS'),
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  accountId: z.string().uuid().optional(),
});
export type TriggerAgentRunRequest = z.infer<typeof TriggerAgentRunRequestSchema>;

export const AgentRunItemSchema = z.object({
  id: z.string().uuid(),
  trigger: z.string(),
  executionMode: AgentExecutionModeSchema,
  llmProvider: z.string(),
  status: z.string(),
  evaluatedEntities: z.number().int(),
  skippedCooldownOrData: z.number().int(),
  proposalsCreated: z.number().int(),
  autoExecutedCount: z.number().int(),
  summary: z.record(z.unknown()).nullable(),
  error: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type AgentRunItem = z.infer<typeof AgentRunItemSchema>;

export const AgentRunsListResponseSchema = z.object({
  data: z.array(AgentRunItemSchema),
  nextCursor: z.string().nullable(),
});
export type AgentRunsListResponse = z.infer<typeof AgentRunsListResponseSchema>;

export const AgentProposalItemSchema = z.object({
  id: z.string().uuid(),
  agentRunId: z.string().uuid(),
  dedupeKey: z.string(),
  autonomyTier: AutonomyTierSchema,
  category: z.string(),
  status: ProposalStatusSchema,
  platform: PlatformSchema.nullable(),
  accountId: z.string().uuid().nullable(),
  targetEntityType: EntityTypeSchema.nullable(),
  targetEntityId: z.string().nullable(),
  actionType: z.string(),
  proposedPayload: z.record(z.unknown()),
  evidence: z.record(z.unknown()),
  rationale: z.string(),
  llmExplanation: z.string().nullable(),
  confidence: z.number(),
  riskLevel: z.string(),
  draftId: z.string().uuid().nullable(),
  auditLogId: z.string().uuid().nullable(),
  rejectionReason: z.string().nullable(),
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
});
export type AgentProposalItem = z.infer<typeof AgentProposalItemSchema>;

export const AgentProposalsQuerySchema = z.object({
  status: ProposalStatusSchema.optional(),
  autonomyTier: AutonomyTierSchema.optional(),
  platform: PlatformSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type AgentProposalsQuery = z.infer<typeof AgentProposalsQuerySchema>;

export const AgentProposalsListResponseSchema = z.object({
  data: z.array(AgentProposalItemSchema),
  nextCursor: z.string().nullable(),
});
export type AgentProposalsListResponse = z.infer<typeof AgentProposalsListResponseSchema>;

export const ApproveProposalRequestSchema = z.object({
  note: z.string().max(500).optional(),
  executeImmediately: z.boolean().default(true),
});
export type ApproveProposalRequest = z.infer<typeof ApproveProposalRequestSchema>;

export const RejectProposalRequestSchema = z.object({
  reason: z.string().min(1).max(500),
});
export type RejectProposalRequest = z.infer<typeof RejectProposalRequestSchema>;

export const ApproveProposalResponseSchema = z.object({
  proposal: AgentProposalItemSchema,
  draftId: z.string().uuid().nullable(),
  executed: z.boolean(),
});
export type ApproveProposalResponse = z.infer<typeof ApproveProposalResponseSchema>;

export const ActionOutcomeItemSchema = z.object({
  id: z.string().uuid(),
  proposalId: z.string().uuid().nullable(),
  draftId: z.string().uuid().nullable(),
  auditLogId: z.string().uuid(),
  platform: PlatformSchema,
  accountId: z.string().uuid(),
  entityType: EntityTypeSchema,
  entityId: z.string(),
  actionType: z.string(),
  executedAt: z.string(),
  evalWindowDays: z.number().int(),
  status: OutcomeEvalStatusSchema,
  baselineMetrics: z.record(z.unknown()),
  postMetrics: z.record(z.unknown()).nullable(),
  trueRoasDelta: z.number().nullable(),
  poasDelta: z.number().nullable(),
  evaluatedAt: z.string().nullable(),
});
export type ActionOutcomeItem = z.infer<typeof ActionOutcomeItemSchema>;

export const ActionOutcomesQuerySchema = z.object({
  status: OutcomeEvalStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type ActionOutcomesQuery = z.infer<typeof ActionOutcomesQuerySchema>;

export const ActionOutcomesListResponseSchema = z.object({
  data: z.array(ActionOutcomeItemSchema),
  nextCursor: z.string().nullable(),
});
export type ActionOutcomesListResponse = z.infer<typeof ActionOutcomesListResponseSchema>;

export const EvaluateOutcomesResponseSchema = z.object({
  evaluated: z.number().int(),
  improved: z.number().int(),
  neutral: z.number().int(),
  degraded: z.number().int(),
});
export type EvaluateOutcomesResponse = z.infer<typeof EvaluateOutcomesResponseSchema>;
