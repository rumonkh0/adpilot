import { z } from 'zod';
import { ConsentConfigSchema } from './advanced.schemas';
import { CurrencyCodeSchema, IsoDateSchema, PlatformSchema } from './schemas';

export const NonNegativeMicrosStringSchema = z
  .string()
  .regex(/^\d+$/, 'Money micros must be a non-negative integer string');

export const TouchpointInputSchema = z.object({
  channel: z.string().min(1).max(80),
  platform: PlatformSchema.nullable().optional(),
  campaignExternalId: z.string().min(1).max(128).nullable().optional(),
  touchType: z.enum(['CLICK', 'VIEW']).default('CLICK'),
  touchedAt: z.string().datetime({ offset: true }),
});
export type TouchpointInput = z.infer<typeof TouchpointInputSchema>;

export const ForwardConversionsConfigSchema = z.object({
  enabled: z.boolean().default(false),
  googleTrackerId: z.string().uuid().optional(),
  metaTrackerId: z.string().uuid().optional(),
  eventSourceUrl: z.string().url().optional(),
  clientIpAddress: z.string().max(64).optional(),
  clientUserAgent: z.string().max(512).optional(),
  fbp: z.string().max(255).optional(),
  consent: ConsentConfigSchema.optional(),
});
export type ForwardConversionsConfig = z.infer<typeof ForwardConversionsConfigSchema>;

export const IngestOrderItemSchema = z.object({
  externalId: z.string().min(1).max(128),
  orderedAt: z.string().datetime({ offset: true }),
  revenueMicros: NonNegativeMicrosStringSchema,
  currency: CurrencyCodeSchema,
  customerExternalId: z.string().min(1).max(128).optional(),
  email: z.string().min(3).max(320).optional(),
  phone: z.string().min(5).max(40).optional(),
  country: z.string().min(2).max(10).optional(),
  isNewCustomer: z.boolean().optional(),
  utmSource: z.string().max(120).optional(),
  utmMedium: z.string().max(120).optional(),
  utmCampaign: z.string().max(200).optional(),
  utmContent: z.string().max(200).optional(),
  utmTerm: z.string().max(200).optional(),
  gclid: z.string().max(255).optional(),
  fbclid: z.string().max(255).optional(),
  landingPage: z.string().max(500).optional(),
  touchpoints: z.array(TouchpointInputSchema).max(50).optional(),
});
export type IngestOrderItem = z.infer<typeof IngestOrderItemSchema>;

export const IngestOrdersRequestSchema = z.object({
  orders: z.array(IngestOrderItemSchema).min(1).max(500),
  forwardConversions: ForwardConversionsConfigSchema.optional(),
});
export type IngestOrdersRequest = z.infer<typeof IngestOrdersRequestSchema>;

export const ForwardedConversionsSummarySchema = z.object({
  googleSent: z.number().int(),
  metaSent: z.number().int(),
  deduplicatedSkipped: z.number().int(),
});
export type ForwardedConversionsSummary = z.infer<typeof ForwardedConversionsSummarySchema>;

export const IngestOrdersResponseSchema = z.object({
  customersUpserted: z.number().int(),
  ordersUpserted: z.number().int(),
  touchpointsCreated: z.number().int(),
  conversionsForwarded: ForwardedConversionsSummarySchema,
});
export type IngestOrdersResponse = z.infer<typeof IngestOrdersResponseSchema>;

export const IngestWebsiteLeadItemSchema = z.object({
  externalId: z.string().min(1).max(128),
  submittedAt: z.string().datetime({ offset: true }),
  formName: z.string().min(1).max(120),
  source: z.string().min(1).max(120).optional(),
  platform: PlatformSchema.nullable().optional(),
  campaignExternalId: z.string().min(1).max(128).optional(),
  estimatedValueMicros: NonNegativeMicrosStringSchema.default('0'),
  currency: CurrencyCodeSchema.default('USD'),
  email: z.string().min(3).max(320).optional(),
  phone: z.string().min(5).max(40).optional(),
  utmSource: z.string().max(120).optional(),
  utmMedium: z.string().max(120).optional(),
  utmCampaign: z.string().max(200).optional(),
  gclid: z.string().max(255).optional(),
  fbclid: z.string().max(255).optional(),
  landingPage: z.string().max(500).optional(),
  attributes: z.record(z.unknown()).optional(),
});
export type IngestWebsiteLeadItem = z.infer<typeof IngestWebsiteLeadItemSchema>;

export const IngestWebsiteLeadsRequestSchema = z.object({
  leads: z.array(IngestWebsiteLeadItemSchema).min(1).max(500),
  forwardConversions: ForwardConversionsConfigSchema.optional(),
});
export type IngestWebsiteLeadsRequest = z.infer<typeof IngestWebsiteLeadsRequestSchema>;

export const IngestWebsiteLeadsResponseSchema = z.object({
  leadsUpserted: z.number().int(),
  conversionsForwarded: ForwardedConversionsSummarySchema,
});
export type IngestWebsiteLeadsResponse = z.infer<typeof IngestWebsiteLeadsResponseSchema>;

export const WebsiteLeadsQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  platform: PlatformSchema.optional(),
  formName: z.string().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type WebsiteLeadsQuery = z.infer<typeof WebsiteLeadsQuerySchema>;

export const WebsiteLeadDtoSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string(),
  submittedAt: z.string(),
  formName: z.string(),
  source: z.string(),
  platform: PlatformSchema.nullable(),
  campaignId: z.string().uuid().nullable(),
  estimatedValueMicros: NonNegativeMicrosStringSchema,
  currency: CurrencyCodeSchema,
  utmSource: z.string().nullable(),
  utmMedium: z.string().nullable(),
  utmCampaign: z.string().nullable(),
  gclid: z.string().nullable(),
  fbclid: z.string().nullable(),
  landingPage: z.string().nullable(),
  hasHashedEmail: z.boolean(),
  hasHashedPhone: z.boolean(),
  attributes: z.record(z.unknown()).nullable(),
  createdAt: z.string(),
});
export type WebsiteLeadDto = z.infer<typeof WebsiteLeadDtoSchema>;

export const WebsiteLeadsListResponseSchema = z.object({
  data: z.array(WebsiteLeadDtoSchema),
  nextCursor: z.string().nullable(),
});
export type WebsiteLeadsListResponse = z.infer<typeof WebsiteLeadsListResponseSchema>;
