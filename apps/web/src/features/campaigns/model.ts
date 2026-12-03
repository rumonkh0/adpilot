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

export type CampaignDetailResponse = z.infer<typeof CampaignDetailResponseSchema>;
export type CampaignDetailAdGroup = z.infer<typeof CampaignDetailAdGroupSchema>;
export type CampaignDetailNegativeKeyword = z.infer<typeof CampaignDetailNegativeKeywordSchema>;
