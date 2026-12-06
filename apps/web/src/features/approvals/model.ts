import {
  DraftStatusSchema,
  GuardrailCheckItemSchema,
  type DraftDetail,
  type DraftKind,
  type DraftStatus,
  type DraftSummary,
  type GuardrailCheckItem,
  type Platform,
  type RecommendationCategory,
  type RecommendationItem,
  type RecommendationPriority,
} from '@adpilot/shared';
import { z } from 'zod';

export type ProposalSource = 'HUMAN_DRAFT' | 'AI_RECOMMENDATION';

export interface ActionProposal {
  id: string;
  source: ProposalSource;
  platform: Platform | null;
  title: string;
  summary: string;
  status: DraftStatus | 'PROPOSED';
  priority?: RecommendationPriority;
  kindOrCategory: DraftKind | RecommendationCategory;
  createdBy: string;
  createdAt: string;
  payload: Record<string, unknown>;
  draft?: DraftSummary;
  recommendation?: RecommendationItem;
}

export const DraftValidationIssueSchema = z.object({
  path: z.string(),
  code: z.string(),
  message: z.string(),
});

export const StoredValidationResultSchema = z.object({
  valid: z.boolean().optional(),
  errors: z.array(DraftValidationIssueSchema).default([]),
  warnings: z.array(DraftValidationIssueSchema).default([]),
});

export const StoredGuardrailResultSchema = z.object({
  passed: z.boolean().optional(),
  checks: z.array(GuardrailCheckItemSchema).default([]),
});

export type DraftValidationIssue = z.infer<typeof DraftValidationIssueSchema>;

export function parseStoredValidation(raw: Record<string, unknown> | null): {
  valid?: boolean;
  errors: DraftValidationIssue[];
  warnings: DraftValidationIssue[];
} | null {
  if (!raw) return null;
  const parsed = StoredValidationResultSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseStoredGuardrail(raw: Record<string, unknown> | null): {
  passed?: boolean;
  checks: GuardrailCheckItem[];
} | null {
  if (!raw) return null;
  const parsed = StoredGuardrailResultSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function draftSummaryToProposal(draft: DraftSummary): ActionProposal {
  return {
    id: draft.id,
    source: 'HUMAN_DRAFT',
    platform: draft.platform,
    title: `${draft.kind.replace(/_/g, ' ')} Draft`,
    summary: `Version ${draft.version} · Created by ${draft.createdBy}`,
    status: draft.status,
    kindOrCategory: draft.kind,
    createdBy: draft.createdBy,
    createdAt: draft.createdAt,
    payload: {},
    draft,
  };
}

export function recommendationToProposal(rec: RecommendationItem): ActionProposal {
  return {
    id: rec.id,
    source: 'AI_RECOMMENDATION',
    platform: rec.platform,
    title: rec.title,
    summary: rec.rationale,
    status: 'PROPOSED',
    priority: rec.priority,
    kindOrCategory: rec.category,
    createdBy: 'Deterministic Rules Engine v1',
    createdAt: '',
    payload: rec.suggestedPayload ?? {},
    recommendation: rec,
  };
}

export const DRAFT_PIPELINE_STEPS: Array<{ status: DraftStatus; label: string }> = [
  { status: 'DRAFT', label: 'Draft' },
  { status: 'VALIDATED', label: 'Validated' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'PUBLISHED', label: 'Published (PAUSED)' },
  { status: 'ACTIVATED', label: 'Activated' },
];

export function isDraftTerminalError(status: DraftStatus): boolean {
  return status === 'REJECTED' || status === 'FAILED';
}

export function getPartialMetaCampaignId(draft: DraftSummary): string | null {
  return draft.status === 'FAILED' && draft.platform === 'META' && draft.kind === 'CAMPAIGN'
    ? draft.externalRef
    : null;
}

export function extractTargetCampaignId(draft: DraftDetail): string | null {
  const cid = draft.payload['campaignId'];
  return typeof cid === 'string' && cid.length > 0 ? cid : null;
}

export { DraftStatusSchema };
