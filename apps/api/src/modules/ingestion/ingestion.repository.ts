import { randomUUID } from 'crypto';
import { OrderStatus, Platform, ProductCogsItem, WebsiteLeadsQuery } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Order, OrderStatus as PrismaOrderStatus, Prisma, Product, WebsiteLead } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface CustomerUpsertRecord {
  readonly externalId: string;
  readonly firstOrderAt: Date;
  readonly acquisitionChannel: string | null;
  readonly country: string | null;
  readonly sha256Email: string | null;
  readonly sha256Phone: string | null;
}

export interface ScopedEntityMaps {
  byPlatformExternalId: Map<string, string | null>;
  byPlatformNameLower: Map<string, string | null>;
  byCampaignExternalId?: Map<string, string | null>;
  byCampaignNameLower?: Map<string, string | null>;
  byExternalIdUnscoped: Map<string, string | null>;
  byNameLowerUnscoped: Map<string, string | null>;
}

function setUniqueOrAmbiguous(map: Map<string, string | null>, key: string, id: string): void {
  const existing = map.get(key);
  if (existing === undefined) {
    map.set(key, id);
  } else if (existing !== id) {
    map.set(key, null);
  }
}

export interface TouchpointInsertRecord {
  readonly channel: string;
  readonly platform: Platform | null;
  readonly campaignId: string | null;
  readonly adId: string | null;
  readonly touchType: 'CLICK' | 'VIEW';
  readonly touchedAt: Date;
  readonly position: number;
}

export interface OrderItemInsertRecord {
  readonly productId: string | null;
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPriceMicros: bigint;
  readonly unitCogsMicros: bigint;
  readonly discountMicros: bigint;
  readonly lineNetMicros: bigint;
  readonly lineCogsMicros: bigint;
}

export interface OrderUpsertRecord {
  readonly externalId: string;
  readonly customerExternalId: string;
  readonly orderedAt: Date;
  readonly status: OrderStatus;
  readonly grossRevenueMicros: bigint;
  readonly discountMicros: bigint;
  readonly shippingChargedMicros: bigint;
  readonly taxMicros: bigint;
  readonly refundedMicros: bigint;
  readonly revenueMicros: bigint;
  readonly currency: string;
  readonly cogsMicros: bigint;
  readonly isEstimatedCogs: boolean;
  readonly shippingCostMicros: bigint;
  readonly paymentFeeMicros: bigint;
  readonly grossProfitMicros: bigint;
  readonly isNewCustomer: boolean;
  readonly utmSource: string | null;
  readonly utmMedium: string | null;
  readonly utmCampaign: string | null;
  readonly utmContent: string | null;
  readonly utmTerm: string | null;
  readonly gclid: string | null;
  readonly fbclid: string | null;
  readonly landingPage: string | null;
  readonly items: readonly OrderItemInsertRecord[];
  readonly touchpoints: readonly TouchpointInsertRecord[];
}

export interface WebsiteLeadUpsertRecord {
  readonly externalId: string;
  readonly submittedAt: Date;
  readonly formName: string;
  readonly source: string;
  readonly platform: Platform | null;
  readonly campaignId: string | null;
  readonly estimatedValueMicros: bigint;
  readonly currency: string;
  readonly utmSource: string | null;
  readonly utmMedium: string | null;
  readonly utmCampaign: string | null;
  readonly gclid: string | null;
  readonly fbclid: string | null;
  readonly landingPage: string | null;
  readonly sha256Email: string | null;
  readonly sha256Phone: string | null;
  readonly attributes: Record<string, unknown> | null;
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

@Injectable()
export class IngestionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findCustomersByHashesOrExternalIds(params: {
    externalIds: readonly string[];
    sha256Emails: readonly string[];
    sha256Phones: readonly string[];
  }): Promise<
    Array<{
      id: string;
      externalId: string;
      firstOrderAt: Date | null;
      sha256Email: string | null;
      sha256Phone: string | null;
    }>
  > {
    const orFilters: Prisma.CustomerWhereInput[] = [];
    if (params.externalIds.length > 0) {
      orFilters.push({ externalId: { in: [...params.externalIds] } });
    }
    if (params.sha256Emails.length > 0) {
      orFilters.push({ sha256Email: { in: [...params.sha256Emails] } });
    }
    if (params.sha256Phones.length > 0) {
      orFilters.push({ sha256Phone: { in: [...params.sha256Phones] } });
    }
    if (orFilters.length === 0) return [];

    return this.prisma.customer.findMany({
      where: { OR: orFilters },
      select: {
        id: true,
        externalId: true,
        firstOrderAt: true,
        sha256Email: true,
        sha256Phone: true,
      },
    });
  }

  async findCampaignMaps(): Promise<ScopedEntityMaps> {
    const campaigns = await this.prisma.campaign.findMany({
      select: { id: true, externalId: true, name: true, platform: true },
    });
    const byPlatformExternalId = new Map<string, string | null>();
    const byPlatformNameLower = new Map<string, string | null>();
    const byExternalIdUnscoped = new Map<string, string | null>();
    const byNameLowerUnscoped = new Map<string, string | null>();

    for (const c of campaigns) {
      const nameLower = c.name.trim().toLowerCase();
      setUniqueOrAmbiguous(byPlatformExternalId, `${c.platform}:${c.externalId}`, c.id);
      setUniqueOrAmbiguous(byPlatformNameLower, `${c.platform}:${nameLower}`, c.id);
      setUniqueOrAmbiguous(byExternalIdUnscoped, c.externalId, c.id);
      setUniqueOrAmbiguous(byNameLowerUnscoped, nameLower, c.id);
    }
    return {
      byPlatformExternalId,
      byPlatformNameLower,
      byExternalIdUnscoped,
      byNameLowerUnscoped,
    };
  }

  async findAdMaps(): Promise<ScopedEntityMaps> {
    const ads = await this.prisma.ad.findMany({
      select: {
        id: true,
        externalId: true,
        name: true,
        platform: true,
        adGroup: { select: { campaignId: true } },
      },
    });
    const byPlatformExternalId = new Map<string, string | null>();
    const byPlatformNameLower = new Map<string, string | null>();
    const byCampaignExternalId = new Map<string, string | null>();
    const byCampaignNameLower = new Map<string, string | null>();
    const byExternalIdUnscoped = new Map<string, string | null>();
    const byNameLowerUnscoped = new Map<string, string | null>();

    for (const a of ads) {
      const nameLower = a.name.trim().toLowerCase();
      const campaignId = a.adGroup.campaignId;
      setUniqueOrAmbiguous(byCampaignExternalId, `${campaignId}:${a.externalId}`, a.id);
      setUniqueOrAmbiguous(byCampaignNameLower, `${campaignId}:${nameLower}`, a.id);
      setUniqueOrAmbiguous(byPlatformExternalId, `${a.platform}:${a.externalId}`, a.id);
      setUniqueOrAmbiguous(byPlatformNameLower, `${a.platform}:${nameLower}`, a.id);
      setUniqueOrAmbiguous(byExternalIdUnscoped, a.externalId, a.id);
      setUniqueOrAmbiguous(byNameLowerUnscoped, nameLower, a.id);
    }
    return {
      byPlatformExternalId,
      byPlatformNameLower,
      byCampaignExternalId,
      byCampaignNameLower,
      byExternalIdUnscoped,
      byNameLowerUnscoped,
    };
  }

  async findExchangeRates(): Promise<
    Array<{ fromCurrency: string; toCurrency: string; rateMicros: bigint }>
  > {
    if (typeof this.prisma.exchangeRate?.findMany !== 'function') {
      return [];
    }
    return this.prisma.exchangeRate.findMany({
      select: { fromCurrency: true, toCurrency: true, rateMicros: true },
    });
  }

  async bulkUpsertOrdersWithTouchpoints(
    customers: readonly CustomerUpsertRecord[],
    orders: readonly OrderUpsertRecord[],
  ): Promise<{ customersUpserted: number; ordersUpserted: number; touchpointsCreated: number }> {
    let customersUpserted = 0;

    for (const batch of chunkArray(customers, 250)) {
      const values = batch.map(
        (c) => Prisma.sql`(
          ${randomUUID()},
          ${c.externalId},
          ${c.firstOrderAt.toISOString()}::timestamptz,
          ${c.acquisitionChannel},
          ${c.country},
          ${c.sha256Email},
          ${c.sha256Phone}
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "customers" (
          "id", "externalId", "firstOrderAt", "acquisitionChannel", "country", "sha256Email", "sha256Phone"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("externalId")
        DO UPDATE SET
          "firstOrderAt" = LEAST(COALESCE("customers"."firstOrderAt", EXCLUDED."firstOrderAt"), EXCLUDED."firstOrderAt"),
          "acquisitionChannel" = COALESCE("customers"."acquisitionChannel", EXCLUDED."acquisitionChannel"),
          "country" = COALESCE(EXCLUDED."country", "customers"."country"),
          "sha256Email" = COALESCE(EXCLUDED."sha256Email", "customers"."sha256Email"),
          "sha256Phone" = COALESCE(EXCLUDED."sha256Phone", "customers"."sha256Phone")
      `;
      customersUpserted += batch.length;
    }

    const dbCustomers = await this.prisma.customer.findMany({
      where: { externalId: { in: customers.map((c) => c.externalId) } },
      select: { id: true, externalId: true },
    });
    const customerIdByExt = new Map(dbCustomers.map((c) => [c.externalId, c.id]));

    let ordersUpserted = 0;
    let touchpointsCreated = 0;

    for (const batch of chunkArray(orders, 250)) {
      const orderValues: Prisma.Sql[] = [];
      const batchExternalIds: string[] = [];

      for (const o of batch) {
        const customerId = customerIdByExt.get(o.customerExternalId);
        if (!customerId) continue;
        batchExternalIds.push(o.externalId);
        orderValues.push(
          Prisma.sql`(
            ${randomUUID()},
            ${o.externalId},
            ${customerId},
            ${o.orderedAt.toISOString()}::timestamptz,
            ${o.status}::"OrderStatus",
            ${o.grossRevenueMicros}::int8,
            ${o.discountMicros}::int8,
            ${o.shippingChargedMicros}::int8,
            ${o.taxMicros}::int8,
            ${o.refundedMicros}::int8,
            ${o.revenueMicros}::int8,
            ${o.currency},
            ${o.cogsMicros}::int8,
            ${o.isEstimatedCogs}::boolean,
            ${o.shippingCostMicros}::int8,
            ${o.paymentFeeMicros}::int8,
            ${o.grossProfitMicros}::int8,
            ${o.isNewCustomer}::boolean,
            ${o.utmSource},
            ${o.utmMedium},
            ${o.utmCampaign},
            ${o.utmContent},
            ${o.utmTerm},
            ${o.gclid},
            ${o.fbclid},
            ${o.landingPage}
          )`,
        );
      }

      if (orderValues.length === 0) continue;

      await this.prisma.$executeRaw`
        INSERT INTO "orders" (
          "id", "externalId", "customerId", "orderedAt", "status",
          "grossRevenueMicros", "discountMicros", "shippingChargedMicros", "taxMicros", "refundedMicros",
          "revenueMicros", "currency",
          "cogsMicros", "isEstimatedCogs", "shippingCostMicros", "paymentFeeMicros", "grossProfitMicros",
          "isNewCustomer",
          "utmSource", "utmMedium", "utmCampaign", "utmContent", "utmTerm",
          "gclid", "fbclid", "landingPage"
        )
        VALUES ${Prisma.join(orderValues)}
        ON CONFLICT ("externalId")
        DO UPDATE SET
          "customerId" = EXCLUDED."customerId",
          "orderedAt" = EXCLUDED."orderedAt",
          "status" = EXCLUDED."status",
          "grossRevenueMicros" = EXCLUDED."grossRevenueMicros",
          "discountMicros" = EXCLUDED."discountMicros",
          "shippingChargedMicros" = EXCLUDED."shippingChargedMicros",
          "taxMicros" = EXCLUDED."taxMicros",
          "refundedMicros" = EXCLUDED."refundedMicros",
          "revenueMicros" = EXCLUDED."revenueMicros",
          "currency" = EXCLUDED."currency",
          "cogsMicros" = EXCLUDED."cogsMicros",
          "isEstimatedCogs" = EXCLUDED."isEstimatedCogs",
          "shippingCostMicros" = EXCLUDED."shippingCostMicros",
          "paymentFeeMicros" = EXCLUDED."paymentFeeMicros",
          "grossProfitMicros" = EXCLUDED."grossProfitMicros",
          "isNewCustomer" = EXCLUDED."isNewCustomer",
          "utmSource" = EXCLUDED."utmSource",
          "utmMedium" = EXCLUDED."utmMedium",
          "utmCampaign" = EXCLUDED."utmCampaign",
          "utmContent" = EXCLUDED."utmContent",
          "utmTerm" = EXCLUDED."utmTerm",
          "gclid" = EXCLUDED."gclid",
          "fbclid" = EXCLUDED."fbclid",
          "landingPage" = EXCLUDED."landingPage"
      `;
      ordersUpserted += orderValues.length;

      const savedOrders = await this.prisma.order.findMany({
        where: { externalId: { in: batchExternalIds } },
        select: { id: true, externalId: true },
      });
      const orderIdByExt = new Map(savedOrders.map((o) => [o.externalId, o.id]));
      const savedOrderIds = savedOrders.map((o) => o.id);

      const tpValues: Prisma.Sql[] = [];
      const itemValues: Prisma.Sql[] = [];
      for (const o of batch) {
        const orderId = orderIdByExt.get(o.externalId);
        if (!orderId) continue;
        for (const tp of o.touchpoints) {
          tpValues.push(
            Prisma.sql`(
              ${randomUUID()},
              ${orderId},
              ${tp.channel},
              ${tp.platform}::"Platform",
              ${tp.campaignId},
              ${tp.adId},
              ${tp.touchType}::"TouchType",
              ${tp.touchedAt.toISOString()}::timestamptz,
              ${tp.position}::int4
            )`,
          );
        }
        for (const li of o.items) {
          itemValues.push(
            Prisma.sql`(
              ${randomUUID()},
              ${orderId},
              ${li.productId},
              ${li.sku},
              ${li.name},
              ${li.quantity}::int4,
              ${li.unitPriceMicros}::int8,
              ${li.unitCogsMicros}::int8,
              ${li.discountMicros}::int8,
              ${li.lineNetMicros}::int8,
              ${li.lineCogsMicros}::int8
            )`,
          );
        }
      }

      await this.prisma.$transaction(async (tx) => {
        if (savedOrderIds.length > 0) {
          await tx.touchPoint.deleteMany({
            where: { orderId: { in: savedOrderIds } },
          });
          await tx.orderItem.deleteMany({
            where: { orderId: { in: savedOrderIds } },
          });
        }
        if (tpValues.length > 0) {
          await tx.$executeRaw`
            INSERT INTO "touchpoints" (
              "id", "orderId", "channel", "platform", "campaignId", "adId",
              "touchType", "touchedAt", "position"
            )
            VALUES ${Prisma.join(tpValues)}
          `;
        }
        if (itemValues.length > 0) {
          await tx.$executeRaw`
            INSERT INTO "order_items" (
              "id", "orderId", "productId", "sku", "name",
              "quantity", "unitPriceMicros", "unitCogsMicros",
              "discountMicros", "lineNetMicros", "lineCogsMicros"
            )
            VALUES ${Prisma.join(itemValues)}
          `;
        }
      });
      touchpointsCreated += tpValues.length;
    }

    return { customersUpserted, ordersUpserted, touchpointsCreated };
  }

  async findProductsBySkus(skus: readonly string[]): Promise<Product[]> {
    if (skus.length === 0) return [];
    return this.prisma.product.findMany({
      where: { sku: { in: [...skus] } },
    });
  }

  async listProducts(): Promise<Product[]> {
    return this.prisma.product.findMany({
      orderBy: [{ isActive: 'desc' }, { sku: 'asc' }],
    });
  }

  async upsertProductsCogs(items: readonly ProductCogsItem[]): Promise<Product[]> {
    return this.prisma.$transaction(async (tx) => {
      const saved: Product[] = [];
      for (const item of items) {
        const product = await tx.product.upsert({
          where: { sku: item.sku },
          update: {
            name: item.name,
            currency: item.currency,
            priceMicros: BigInt(item.priceMicros),
            unitCogsMicros: BigInt(item.unitCogsMicros),
            isActive: item.isActive,
            ...(item.stockQuantity !== undefined ? { stockQuantity: item.stockQuantity } : {}),
            ...(item.category !== undefined ? { category: item.category } : {}),
          },
          create: {
            sku: item.sku,
            name: item.name,
            currency: item.currency,
            priceMicros: BigInt(item.priceMicros),
            unitCogsMicros: BigInt(item.unitCogsMicros),
            stockQuantity: item.stockQuantity ?? 100,
            category: item.category ?? null,
            isActive: item.isActive,
          },
        });
        saved.push(product);
      }
      return saved;
    });
  }

  async findOrderByExternalId(externalId: string): Promise<Order | null> {
    return this.prisma.order.findUnique({ where: { externalId } });
  }

  async updateOrderStatus(params: {
    externalId: string;
    status: OrderStatus;
    refundedMicros: bigint;
    revenueMicros: bigint;
    grossProfitMicros: bigint;
  }): Promise<Order> {
    return this.prisma.order.update({
      where: { externalId: params.externalId },
      data: {
        status: params.status as PrismaOrderStatus,
        refundedMicros: params.refundedMicros,
        revenueMicros: params.revenueMicros,
        grossProfitMicros: params.grossProfitMicros,
      },
    });
  }

  async bulkUpsertWebsiteLeads(leads: readonly WebsiteLeadUpsertRecord[]): Promise<number> {
    if (leads.length === 0) return 0;

    let total = 0;
    for (const batch of chunkArray(leads, 250)) {
      const values = batch.map((l) => {
        const attrsJson = l.attributes ? JSON.stringify(l.attributes) : null;
        return Prisma.sql`(
          ${randomUUID()},
          ${l.externalId},
          ${l.submittedAt.toISOString()}::timestamptz,
          ${l.formName},
          ${l.source},
          ${l.platform}::"Platform",
          ${l.campaignId},
          ${l.estimatedValueMicros}::int8,
          ${l.currency},
          ${l.utmSource},
          ${l.utmMedium},
          ${l.utmCampaign},
          ${l.gclid},
          ${l.fbclid},
          ${l.landingPage},
          ${l.sha256Email},
          ${l.sha256Phone},
          ${attrsJson}::jsonb
        )`;
      });

      await this.prisma.$executeRaw`
        INSERT INTO "website_leads" (
          "id", "externalId", "submittedAt", "formName", "source",
          "platform", "campaignId", "estimatedValueMicros", "currency",
          "utmSource", "utmMedium", "utmCampaign", "gclid", "fbclid",
          "landingPage", "sha256Email", "sha256Phone", "attributes"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("externalId")
        DO UPDATE SET
          "submittedAt" = EXCLUDED."submittedAt",
          "formName" = EXCLUDED."formName",
          "source" = EXCLUDED."source",
          "platform" = EXCLUDED."platform",
          "campaignId" = EXCLUDED."campaignId",
          "estimatedValueMicros" = EXCLUDED."estimatedValueMicros",
          "currency" = EXCLUDED."currency",
          "utmSource" = EXCLUDED."utmSource",
          "utmMedium" = EXCLUDED."utmMedium",
          "utmCampaign" = EXCLUDED."utmCampaign",
          "gclid" = EXCLUDED."gclid",
          "fbclid" = EXCLUDED."fbclid",
          "landingPage" = EXCLUDED."landingPage",
          "sha256Email" = COALESCE(EXCLUDED."sha256Email", "website_leads"."sha256Email"),
          "sha256Phone" = COALESCE(EXCLUDED."sha256Phone", "website_leads"."sha256Phone"),
          "attributes" = EXCLUDED."attributes"
      `;
      total += batch.length;
    }

    return total;
  }

  async listWebsiteLeads(query: WebsiteLeadsQuery): Promise<{
    items: WebsiteLead[];
    nextCursor: string | null;
  }> {
    const where: Prisma.WebsiteLeadWhereInput = {
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.formName ? { formName: query.formName } : {}),
      ...(query.from || query.to
        ? {
            submittedAt: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };

    const offset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
    const rows = await this.prisma.websiteLead.findMany({
      where,
      orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: query.limit + 1,
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? String(offset + query.limit) : null;

    return { items, nextCursor };
  }
}
