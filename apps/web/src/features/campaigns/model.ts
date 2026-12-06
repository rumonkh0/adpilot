import {
  CurrencyCodeSchema,
  EntityStatusSchema,
  MicrosStringSchema,
  PlatformSchema,
} from '@adpilot/shared';
import { z } from 'zod';

export const CampaignDetailAdGroupSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string(),
  name: z.string(),
  status: EntityStatusSchema,
  dailyBudgetMicros: MicrosStringSchema.nullable(),
  lifetimeBudgetMicros: MicrosStringSchema.nullable(),
  adSchedule: z.unknown().nullable(),
  learningStatus: z.string().nullable(),
});

export const CampaignDetailNegativeKeywordSchema = z.object({
  id: z.string().uuid(),
  text: z.string(),
  matchType: z.string(),
  source: z.string().nullable().optional(),
});

export const CampaignDetailResponseSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  name: z.string(),
  objective: z.string().nullable(),
  channelType: z.string().nullable(),
  status: EntityStatusSchema,
  currency: CurrencyCodeSchema,
  dailyBudgetMicros: MicrosStringSchema.nullable(),
  lifetimeBudgetMicros: MicrosStringSchema.nullable(),
  adSchedule: z.unknown().nullable(),
  platformConfig: z.unknown().nullable(),
  biddingStrategy: z.string().nullable(),
  adGroups: z.array(CampaignDetailAdGroupSchema),
  negativeKeywords: z.array(CampaignDetailNegativeKeywordSchema),
});

export const UpdateStatusResponseSchema = z.object({
  id: z.string().uuid(),
  status: EntityStatusSchema,
});

export const UpdateCampaignBudgetResponseSchema = z.object({
  id: z.string().uuid(),
  dailyBudgetMicros: MicrosStringSchema.nullable(),
  lifetimeBudgetMicros: MicrosStringSchema.nullable(),
  currency: CurrencyCodeSchema,
});

export const UpdateCampaignBiddingResponseSchema = z.object({
  id: z.string().uuid(),
  biddingStrategy: z.string().nullable(),
  platformConfig: z.unknown().nullable(),
  currency: CurrencyCodeSchema,
});

export const AddNegativeKeywordsResponseSchema = z.object({
  data: z.array(CampaignDetailNegativeKeywordSchema),
});

export const DeleteResponseSchema = z.object({
  deleted: z.literal(true),
});

export const UpdateAdGroupBudgetResponseSchema = z.object({
  id: z.string().uuid(),
  dailyBudgetMicros: MicrosStringSchema.nullable(),
  lifetimeBudgetMicros: MicrosStringSchema.nullable(),
  bidAmountMicros: MicrosStringSchema.nullable(),
  currency: CurrencyCodeSchema,
});

export type CampaignDetailResponse = z.infer<typeof CampaignDetailResponseSchema>;
export type CampaignDetailAdGroup = z.infer<typeof CampaignDetailAdGroupSchema>;
export type CampaignDetailNegativeKeyword = z.infer<typeof CampaignDetailNegativeKeywordSchema>;
export type UpdateStatusResponse = z.infer<typeof UpdateStatusResponseSchema>;
export type UpdateCampaignBudgetResponse = z.infer<typeof UpdateCampaignBudgetResponseSchema>;
export type UpdateCampaignBiddingResponse = z.infer<typeof UpdateCampaignBiddingResponseSchema>;
export type AddNegativeKeywordsResponse = z.infer<typeof AddNegativeKeywordsResponseSchema>;
export type UpdateAdGroupBudgetResponse = z.infer<typeof UpdateAdGroupBudgetResponseSchema>;

export function adPerformancePath(type: 'AD' | 'AD_GROUP', id: string): string {
  return type === 'AD' ? `/analytics/ads/${id}` : `/analytics/ad-groups/${id}`;
}
