import { z } from 'zod';
import { ConsentConfigSchema } from './advanced.schemas';
import {
  CurrencyCodeSchema,
  IsoDateSchema,
  OrderStatusSchema,
  PlatformSchema,
} from './schemas';

export const NonNegativeMicrosStringSchema = z
  .string()
  .regex(/^\d+$/, 'Money micros must be a non-negative integer string');

export const TouchpointInputSchema = z.object({
  channel: z.string().min(1).max(80),
  platform: PlatformSchema.nullable().optional(),
  campaignExternalId: z.string().min(1).max(128).nullable().optional(),
  adExternalId: z.string().min(1).max(128).nullable().optional(),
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

export const IngestOrderLineItemSchema = z.object({
  sku: z.string().min(1).max(128),
  name: z.string().min(1).max(200),
  quantity: z.number().int().min(1).max(10000),
  unitPriceMicros: NonNegativeMicrosStringSchema,
  unitCogsMicros: NonNegativeMicrosStringSchema.optional(),
  discountMicros: NonNegativeMicrosStringSchema.optional(),
});
export type IngestOrderLineItem = z.infer<typeof IngestOrderLineItemSchema>;

export const IngestOrderItemSchema = z.object({
  externalId: z.string().min(1).max(128),
  orderedAt: z.string().datetime({ offset: true }),
  status: OrderStatusSchema.optional(),
  revenueMicros: NonNegativeMicrosStringSchema,
  grossRevenueMicros: NonNegativeMicrosStringSchema.optional(),
  discountMicros: NonNegativeMicrosStringSchema.optional(),
  shippingChargedMicros: NonNegativeMicrosStringSchema.optional(),
  taxMicros: NonNegativeMicrosStringSchema.optional(),
  refundedMicros: NonNegativeMicrosStringSchema.optional(),
  cogsMicros: NonNegativeMicrosStringSchema.optional(),
  shippingCostMicros: NonNegativeMicrosStringSchema.optional(),
  paymentFeeMicros: NonNegativeMicrosStringSchema.optional(),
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
  items: z.array(IngestOrderLineItemSchema).max(100).optional(),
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

// ─── Order Lifecycle & SKU COGS Catalog Schemas (Phase 3) ───

export const UpdateOrderStatusRequestSchema = z.object({
  status: OrderStatusSchema,
  refundedMicros: NonNegativeMicrosStringSchema.optional(),
  reason: z.string().max(500).optional(),
});
export type UpdateOrderStatusRequest = z.infer<typeof UpdateOrderStatusRequestSchema>;

export const UpdateOrderStatusResponseSchema = z.object({
  externalId: z.string(),
  status: OrderStatusSchema,
  revenueMicros: NonNegativeMicrosStringSchema,
  refundedMicros: NonNegativeMicrosStringSchema,
  grossProfitMicros: z.string().regex(/^-?\d+$/),
});
export type UpdateOrderStatusResponse = z.infer<typeof UpdateOrderStatusResponseSchema>;

export const ProductCogsItemSchema = z.object({
  sku: z.string().min(1).max(128),
  name: z.string().min(1).max(200),
  currency: CurrencyCodeSchema.default('USD'),
  priceMicros: NonNegativeMicrosStringSchema,
  unitCogsMicros: NonNegativeMicrosStringSchema,
  stockQuantity: z.number().int().min(0).optional(),
  category: z.string().max(120).nullable().optional(),
  isActive: z.boolean().default(true),
});
export type ProductCogsItem = z.infer<typeof ProductCogsItemSchema>;

export const ProductDtoSchema = z.object({
  id: z.string().uuid(),
  sku: z.string(),
  name: z.string(),
  currency: CurrencyCodeSchema,
  priceMicros: NonNegativeMicrosStringSchema,
  unitCogsMicros: NonNegativeMicrosStringSchema,
  stockQuantity: z.number().int().min(0),
  category: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProductDto = z.infer<typeof ProductDtoSchema>;

export const ProductStockUpdateItemSchema = z.object({
  sku: z.string().min(1).max(128),
  stockQuantity: z.number().int().min(0).max(10_000_000),
});
export type ProductStockUpdateItem = z.infer<typeof ProductStockUpdateItemSchema>;

export const UpdateProductsStockRequestSchema = z.object({
  products: z.array(ProductStockUpdateItemSchema).min(1).max(500),
});
export type UpdateProductsStockRequest = z.infer<typeof UpdateProductsStockRequestSchema>;

export const UpdateProductsStockResponseSchema = z.object({
  updated: z.number().int(),
  products: z.array(ProductDtoSchema),
});
export type UpdateProductsStockResponse = z.infer<typeof UpdateProductsStockResponseSchema>;

export const AdProductLinkItemSchema = z.object({
  id: z.string().uuid(),
  adId: z.string().uuid(),
  productId: z.string().uuid(),
  sku: z.string(),
  productName: z.string(),
  stockQuantity: z.number().int().min(0),
  isPrimary: z.boolean(),
  autoPausedByStock: z.boolean(),
});
export type AdProductLinkItem = z.infer<typeof AdProductLinkItemSchema>;

export const AdProductLinksResponseSchema = z.object({
  adId: z.string().uuid(),
  data: z.array(AdProductLinkItemSchema),
});
export type AdProductLinksResponse = z.infer<typeof AdProductLinksResponseSchema>;

export const UpsertAdProductLinksRequestSchema = z.object({
  links: z
    .array(
      z.object({
        sku: z.string().min(1).max(128),
        isPrimary: z.boolean().default(true),
      }),
    )
    .max(50),
});
export type UpsertAdProductLinksRequest = z.infer<typeof UpsertAdProductLinksRequestSchema>;

export const UpsertProductsCogsRequestSchema = z.object({
  products: z.array(ProductCogsItemSchema).min(1).max(500),
});
export type UpsertProductsCogsRequest = z.infer<typeof UpsertProductsCogsRequestSchema>;

export const UpsertProductsCogsResponseSchema = z.object({
  upserted: z.number().int(),
  products: z.array(ProductDtoSchema),
});
export type UpsertProductsCogsResponse = z.infer<typeof UpsertProductsCogsResponseSchema>;

export const ProductsListResponseSchema = z.object({
  data: z.array(ProductDtoSchema),
});
export type ProductsListResponse = z.infer<typeof ProductsListResponseSchema>;
