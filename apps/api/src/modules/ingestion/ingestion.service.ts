import {
  DbMode,
  ForwardConversionsConfig,
  ForwardedConversionsSummary,
  IngestOrderItem,
  IngestOrdersRequest,
  IngestOrdersResponse,
  IngestWebsiteLeadItem,
  IngestWebsiteLeadsRequest,
  IngestWebsiteLeadsResponse,
  parseMicros,
  Platform,
  ProductDto,
  ProductsListResponse,
  ServerConversionEventItem,
  UpdateOrderStatusRequest,
  UpdateOrderStatusResponse,
  UpsertProductsCogsRequest,
  UpsertProductsCogsResponse,
  WebsiteLeadDto,
  WebsiteLeadsListResponse,
  WebsiteLeadsQuery,
} from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Product, WebsiteLead } from '@prisma/client';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { normalizeAndHashEmail, normalizeAndHashPhone } from '../../common/crypto/pii-hash';
import { CurrencyMismatchError, NotFoundError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { computeGrossProfitMicros } from '../analytics/analytics.math';
import { AuditService } from '../audit/audit.service';
import { PlatformOpsService } from '../platform-ops/platform-ops.service';
import {
  CustomerUpsertRecord,
  IngestionRepository,
  ScopedEntityMaps,
  OrderItemInsertRecord,
  OrderUpsertRecord,
  TouchpointInsertRecord,
  WebsiteLeadUpsertRecord,
} from './ingestion.repository';

function inferPlatformFromSignals(signals: {
  explicitPlatform?: Platform | null;
  gclid?: string | null;
  fbclid?: string | null;
  utmSource?: string | null;
  source?: string | null;
}): { channel: string; platform: Platform | null } {
  if (signals.explicitPlatform === 'GOOGLE') {
    return { channel: 'google_ads', platform: 'GOOGLE' };
  }
  if (signals.explicitPlatform === 'META') {
    return { channel: 'meta_ads', platform: 'META' };
  }
  if (signals.gclid) {
    return { channel: 'google_ads', platform: 'GOOGLE' };
  }
  if (signals.fbclid) {
    return { channel: 'meta_ads', platform: 'META' };
  }

  const src = (signals.utmSource ?? signals.source ?? '').trim().toLowerCase();
  if (src === 'google_ads' || src === 'google' || src === 'adwords') {
    return { channel: 'google_ads', platform: 'GOOGLE' };
  }
  if (
    src === 'meta_ads' ||
    src === 'meta' ||
    src === 'facebook' ||
    src === 'fb' ||
    src === 'instagram' ||
    src === 'ig'
  ) {
    return { channel: 'meta_ads', platform: 'META' };
  }
  return { channel: src.length > 0 ? src : 'direct', platform: null };
}

function mapWebsiteLead(l: WebsiteLead): WebsiteLeadDto {
  return {
    id: l.id,
    externalId: l.externalId,
    submittedAt: l.submittedAt.toISOString(),
    formName: l.formName,
    source: l.source,
    platform: l.platform,
    campaignId: l.campaignId,
    estimatedValueMicros: l.estimatedValueMicros.toString(),
    currency: l.currency,
    utmSource: l.utmSource,
    utmMedium: l.utmMedium,
    utmCampaign: l.utmCampaign,
    gclid: l.gclid,
    fbclid: l.fbclid,
    landingPage: l.landingPage,
    hasHashedEmail: Boolean(l.sha256Email),
    hasHashedPhone: Boolean(l.sha256Phone),
    attributes:
      typeof l.attributes === 'object' && l.attributes !== null && !Array.isArray(l.attributes)
        ? (l.attributes as Record<string, unknown>)
        : null,
    createdAt: l.createdAt.toISOString(),
  };
}

@Injectable()
export class IngestionService {
  constructor(
    private readonly repo: IngestionRepository,
    private readonly platformOpsService: PlatformOpsService,
    private readonly auditService: AuditService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  private get dbMode(): DbMode {
    return this.envConfig.MODE.toUpperCase() as DbMode;
  }

  private resolveCampaignId(
    maps: ScopedEntityMaps,
    platform: Platform | null | undefined,
    externalId?: string | null,
    fallbackName?: string | null,
  ): string | null {
    const ext = externalId?.trim();
    if (ext) {
      if (platform) {
        const hit = maps.byPlatformExternalId.get(`${platform}:${ext}`);
        if (hit !== undefined) return hit;
      } else {
        const hit = maps.byExternalIdUnscoped.get(ext);
        if (hit !== undefined) return hit;
      }
    }
    const name = fallbackName?.trim();
    if (name) {
      const nameLower = name.toLowerCase();
      if (platform) {
        const byExt = maps.byPlatformExternalId.get(`${platform}:${name}`);
        if (byExt !== undefined) return byExt;
        const byName = maps.byPlatformNameLower.get(`${platform}:${nameLower}`);
        if (byName !== undefined) return byName;
      } else {
        const byExt = maps.byExternalIdUnscoped.get(name);
        if (byExt !== undefined) return byExt;
        const byName = maps.byNameLowerUnscoped.get(nameLower);
        if (byName !== undefined) return byName;
      }
    }
    return null;
  }

  private resolveAdId(
    maps: ScopedEntityMaps,
    platform: Platform | null | undefined,
    campaignId: string | null,
    externalId?: string | null,
    fallbackName?: string | null,
  ): string | null {
    const ext = externalId?.trim();
    if (ext) {
      if (campaignId && maps.byCampaignExternalId) {
        const hit = maps.byCampaignExternalId.get(`${campaignId}:${ext}`);
        if (hit !== undefined) return hit;
      }
      if (platform) {
        const hit = maps.byPlatformExternalId.get(`${platform}:${ext}`);
        if (hit !== undefined) return hit;
      } else if (!campaignId) {
        const hit = maps.byExternalIdUnscoped.get(ext);
        if (hit !== undefined) return hit;
      }
    }
    const name = fallbackName?.trim();
    if (name) {
      const nameLower = name.toLowerCase();
      if (campaignId && maps.byCampaignExternalId && maps.byCampaignNameLower) {
        const byExt = maps.byCampaignExternalId.get(`${campaignId}:${name}`);
        if (byExt !== undefined) return byExt;
        const byName = maps.byCampaignNameLower.get(`${campaignId}:${nameLower}`);
        if (byName !== undefined) return byName;
      }
      if (platform) {
        const byExt = maps.byPlatformExternalId.get(`${platform}:${name}`);
        if (byExt !== undefined) return byExt;
        const byName = maps.byPlatformNameLower.get(`${platform}:${nameLower}`);
        if (byName !== undefined) return byName;
      } else if (!campaignId) {
        const byExt = maps.byExternalIdUnscoped.get(name);
        if (byExt !== undefined) return byExt;
        const byName = maps.byNameLowerUnscoped.get(nameLower);
        if (byName !== undefined) return byName;
      }
    }
    return null;
  }

  private buildForwardEvent(params: {
    eventId: string;
    eventName: 'Purchase' | 'Lead';
    eventTime: string;
    valueMicros: string;
    currency: string;
    orderId?: string;
    gclid?: string;
    fbclid?: string;
    email?: string;
    phone?: string;
    landingPage?: string;
    config: ForwardConversionsConfig;
  }): ServerConversionEventItem {
    return {
      eventId: params.eventId,
      eventName: params.eventName,
      eventTime: params.eventTime,
      valueMicros: params.valueMicros,
      currency: params.currency,
      ...(params.orderId ? { orderId: params.orderId } : {}),
      ...(params.gclid ? { gclid: params.gclid } : {}),
      ...(params.fbclid ? { fbclid: params.fbclid } : {}),
      ...(params.config.fbp ? { fbp: params.config.fbp } : {}),
      ...(params.email ? { email: params.email } : {}),
      ...(params.phone ? { phone: params.phone } : {}),
      ...(params.config.clientIpAddress ? { clientIpAddress: params.config.clientIpAddress } : {}),
      ...(params.config.clientUserAgent ? { clientUserAgent: params.config.clientUserAgent } : {}),
      ...(params.config.eventSourceUrl
        ? { eventSourceUrl: params.config.eventSourceUrl }
        : params.landingPage && params.landingPage.startsWith('http')
          ? { eventSourceUrl: params.landingPage }
          : {}),
      ...(params.config.consent ? { consent: params.config.consent } : {}),
    };
  }

  private async forwardBatchConversions(
    config: ForwardConversionsConfig | undefined,
    googleEvents: ServerConversionEventItem[],
    metaEvents: ServerConversionEventItem[],
    ctx: RequestContext,
  ): Promise<ForwardedConversionsSummary> {
    if (!config?.enabled) {
      return { googleSent: 0, metaSent: 0, deduplicatedSkipped: 0 };
    }

    let googleSent = 0;
    let metaSent = 0;
    let deduplicatedSkipped = 0;

    if (config.googleTrackerId && googleEvents.length > 0) {
      const res = await this.platformOpsService.sendConversionEvents(
        { trackerId: config.googleTrackerId, events: googleEvents },
        ctx,
      );
      googleSent += res.sent;
      deduplicatedSkipped += res.deduplicatedSkipped;
    }

    if (config.metaTrackerId && metaEvents.length > 0) {
      const res = await this.platformOpsService.sendConversionEvents(
        { trackerId: config.metaTrackerId, events: metaEvents },
        ctx,
      );
      metaSent += res.sent;
      deduplicatedSkipped += res.deduplicatedSkipped;
    }

    return { googleSent, metaSent, deduplicatedSkipped };
  }

  async ingestOrders(
    body: IngestOrdersRequest,
    ctx: RequestContext,
  ): Promise<IngestOrdersResponse> {
    // 1. Pre-hash PII in memory; never persist or log raw email/phone
    const hashedPerOrder = body.orders.map((item) => ({
      item,
      sha256Email: item.email ? normalizeAndHashEmail(item.email) : null,
      sha256Phone: item.phone ? normalizeAndHashPhone(item.phone) : null,
    }));

    const existingCustomers = await this.repo.findCustomersByHashesOrExternalIds({
      externalIds: hashedPerOrder
        .map((x) => x.item.customerExternalId)
        .filter((v): v is string => Boolean(v)),
      sha256Emails: hashedPerOrder
        .map((x) => x.sha256Email)
        .filter((v): v is string => Boolean(v)),
      sha256Phones: hashedPerOrder
        .map((x) => x.sha256Phone)
        .filter((v): v is string => Boolean(v)),
    });

    const existingByExt = new Map(existingCustomers.map((c) => [c.externalId, c]));
    const existingByEmail = new Map(
      existingCustomers
        .filter((c) => Boolean(c.sha256Email))
        .map((c) => [c.sha256Email!, c]),
    );
    const existingByPhone = new Map(
      existingCustomers
        .filter((c) => Boolean(c.sha256Phone))
        .map((c) => [c.sha256Phone!, c]),
    );

    const [campaignMaps, adMaps] = await Promise.all([
      this.repo.findCampaignMaps(),
      this.repo.findAdMaps(),
    ]);
    const skus = Array.from(
      new Set(
        body.orders.flatMap((o) => (o.items ?? []).map((li) => li.sku)),
      ),
    );
    const [products, exchangeRates] = await Promise.all([
      this.repo.findProductsBySkus(skus),
      this.repo.findExchangeRates(),
    ]);
    const productBySku = new Map(products.map((p) => [p.sku, p]));
    const rateMap = new Map<string, bigint>();
    for (const r of exchangeRates) {
      rateMap.set(`${r.fromCurrency}->${r.toCurrency}`, r.rateMicros);
    }
    const convertCogsToOrderCurrency = (
      unitCogsMicros: bigint,
      productCurrency: string,
      orderCurrency: string,
    ): bigint => {
      if (productCurrency === orderCurrency) return unitCogsMicros;
      const direct = rateMap.get(`${productCurrency}->${orderCurrency}`);
      if (direct && direct > 0n) {
        return (unitCogsMicros * direct) / 1_000_000n;
      }
      const reverse = rateMap.get(`${orderCurrency}->${productCurrency}`);
      if (reverse && reverse > 0n) {
        return (unitCogsMicros * 1_000_000n) / reverse;
      }
      throw new CurrencyMismatchError(
        `Cannot convert product COGS from ${productCurrency} to order currency ${orderCurrency} without an exchange rate.`,
        { productCurrency, orderCurrency },
      );
    };
    const defaultCogsPctBigInt = BigInt(Math.round(this.envConfig.DEFAULT_COGS_PCT));

    const customerMap = new Map<string, CustomerUpsertRecord>();
    const orderMap = new Map<string, OrderUpsertRecord>();
    const earliestByCustomerExt = new Map<string, Date>();

    const googleForwardEvents: ServerConversionEventItem[] = [];
    const metaForwardEvents: ServerConversionEventItem[] = [];

    for (const { item, sha256Email, sha256Phone } of hashedPerOrder) {
      const matchedCustomer =
        (item.customerExternalId ? existingByExt.get(item.customerExternalId) : undefined) ??
        (sha256Email ? existingByEmail.get(sha256Email) : undefined) ??
        (sha256Phone ? existingByPhone.get(sha256Phone) : undefined);

      const resolvedCustomerExtId =
        item.customerExternalId ??
        matchedCustomer?.externalId ??
        (sha256Email
          ? `cust_sha256_${sha256Email.slice(0, 24)}`
          : sha256Phone
            ? `cust_sha256_${sha256Phone.slice(0, 24)}`
            : `guest_${item.externalId}`);

      const orderedAtDate = new Date(item.orderedAt);
      const inferredSignal = inferPlatformFromSignals({
        gclid: item.gclid,
        fbclid: item.fbclid,
        utmSource: item.utmSource,
      });

      const prevCustomer = customerMap.get(resolvedCustomerExtId);
      const existingFirstOrder = matchedCustomer?.firstOrderAt ?? earliestByCustomerExt.get(resolvedCustomerExtId) ?? null;

      let computedIsNew = item.isNewCustomer;
      if (computedIsNew === undefined) {
        computedIsNew =
          existingFirstOrder === null || orderedAtDate.getTime() <= existingFirstOrder.getTime();
      }

      const candidateFirstOrder =
        prevCustomer && prevCustomer.firstOrderAt.getTime() < orderedAtDate.getTime()
          ? prevCustomer.firstOrderAt
          : orderedAtDate;
      earliestByCustomerExt.set(resolvedCustomerExtId, candidateFirstOrder);

      customerMap.set(resolvedCustomerExtId, {
        externalId: resolvedCustomerExtId,
        firstOrderAt: candidateFirstOrder,
        acquisitionChannel: prevCustomer?.acquisitionChannel ?? inferredSignal.channel,
        country: item.country?.toUpperCase() ?? prevCustomer?.country ?? null,
        sha256Email: sha256Email ?? prevCustomer?.sha256Email ?? null,
        sha256Phone: sha256Phone ?? prevCustomer?.sha256Phone ?? null,
      });

      const touchpoints: TouchpointInsertRecord[] = this.resolveOrderTouchpoints(
        item,
        orderedAtDate,
        inferredSignal,
        campaignMaps,
        adMaps,
      );

      const status = item.status ?? 'COMPLETED';
      const discountMicros = item.discountMicros ? parseMicros(item.discountMicros) : 0n;
      const shippingChargedMicros = item.shippingChargedMicros
        ? parseMicros(item.shippingChargedMicros)
        : 0n;
      const taxMicros = item.taxMicros ? parseMicros(item.taxMicros) : 0n;
      const refundedMicros = item.refundedMicros ? parseMicros(item.refundedMicros) : 0n;
      const suppliedRevenueMicros = parseMicros(item.revenueMicros);
      const grossRevenueMicros = item.grossRevenueMicros
        ? parseMicros(item.grossRevenueMicros)
        : suppliedRevenueMicros + discountMicros;
      const rawNet = item.grossRevenueMicros
        ? grossRevenueMicros - discountMicros + shippingChargedMicros - refundedMicros
        : suppliedRevenueMicros - refundedMicros;
      const netRevenueMicros = rawNet < 0n ? 0n : rawNet;

      let lineEstimatedCogs = false;
      const resolvedItems: OrderItemInsertRecord[] = (item.items ?? []).map((li) => {
        const product = productBySku.get(li.sku);
        const unitPriceMicros = parseMicros(li.unitPriceMicros);
        const liDiscountMicros = li.discountMicros ? parseMicros(li.discountMicros) : 0n;
        const rawLineNet = unitPriceMicros * BigInt(li.quantity) - liDiscountMicros;
        const lineNetMicros = rawLineNet < 0n ? 0n : rawLineNet;

        let unitCogsMicros: bigint;
        if (li.unitCogsMicros !== undefined) {
          unitCogsMicros = parseMicros(li.unitCogsMicros);
        } else if (product) {
          unitCogsMicros = convertCogsToOrderCurrency(
            product.unitCogsMicros,
            product.currency,
            item.currency,
          );
        } else {
          unitCogsMicros = (unitPriceMicros * defaultCogsPctBigInt) / 100n;
          lineEstimatedCogs = true;
        }

        return {
          productId: product?.id ?? null,
          sku: li.sku,
          name: li.name,
          quantity: li.quantity,
          unitPriceMicros,
          unitCogsMicros,
          discountMicros: liDiscountMicros,
          lineNetMicros,
          lineCogsMicros: unitCogsMicros * BigInt(li.quantity),
        };
      });

      let cogsMicros: bigint;
      let isEstimatedCogs = false;
      if (item.cogsMicros !== undefined) {
        cogsMicros = parseMicros(item.cogsMicros);
      } else if (resolvedItems.length > 0) {
        cogsMicros = resolvedItems.reduce((acc, li) => acc + li.lineCogsMicros, 0n);
        isEstimatedCogs = lineEstimatedCogs;
      } else {
        cogsMicros = (netRevenueMicros * defaultCogsPctBigInt) / 100n;
        isEstimatedCogs = true;
      }

      const shippingCostMicros = item.shippingCostMicros
        ? parseMicros(item.shippingCostMicros)
        : 0n;
      const paymentFeeMicros = item.paymentFeeMicros ? parseMicros(item.paymentFeeMicros) : 0n;
      const grossProfitMicros =
        status === 'CANCELLED' || status === 'FAILED'
          ? 0n
          : computeGrossProfitMicros(
              netRevenueMicros,
              cogsMicros,
              shippingCostMicros,
              paymentFeeMicros,
            );

      orderMap.set(item.externalId, {
        externalId: item.externalId,
        customerExternalId: resolvedCustomerExtId,
        orderedAt: orderedAtDate,
        status,
        grossRevenueMicros,
        discountMicros,
        shippingChargedMicros,
        taxMicros,
        refundedMicros,
        revenueMicros: netRevenueMicros,
        currency: item.currency,
        cogsMicros,
        isEstimatedCogs,
        shippingCostMicros,
        paymentFeeMicros,
        grossProfitMicros,
        isNewCustomer: computedIsNew,
        utmSource: item.utmSource ?? null,
        utmMedium: item.utmMedium ?? null,
        utmCampaign: item.utmCampaign ?? null,
        utmContent: item.utmContent ?? null,
        utmTerm: item.utmTerm ?? null,
        gclid: item.gclid ?? null,
        fbclid: item.fbclid ?? null,
        landingPage: item.landingPage ?? null,
        items: resolvedItems,
        touchpoints,
      });

      const isRecognizedStatus = status === 'COMPLETED' || status === 'PROCESSING';
      if (body.forwardConversions?.enabled && isRecognizedStatus) {
        const evt = this.buildForwardEvent({
          eventId: `order:${item.externalId}`,
          eventName: 'Purchase',
          eventTime: item.orderedAt,
          valueMicros: netRevenueMicros.toString(),
          currency: item.currency,
          orderId: item.externalId,
          gclid: item.gclid,
          fbclid: item.fbclid,
          email: item.email,
          phone: item.phone,
          landingPage: item.landingPage,
          config: body.forwardConversions,
        });
        if (item.gclid || item.email || item.phone) {
          googleForwardEvents.push(evt);
        }
        if (item.fbclid || body.forwardConversions.fbp || item.email || item.phone) {
          metaForwardEvents.push(evt);
        }
      }
    }

    const dbResult = await this.repo.bulkUpsertOrdersWithTouchpoints(
      Array.from(customerMap.values()),
      Array.from(orderMap.values()),
    );

    const conversionsForwarded = await this.forwardBatchConversions(
      body.forwardConversions,
      googleForwardEvents,
      metaForwardEvents,
      ctx,
    );

    // Zero raw PII in audit_log: record counts and non-PII summary only
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'webhook.orders_ingest',
      entityType: 'ORDER',
      entityId: null,
      platform: null,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: {
        customersUpserted: dbResult.customersUpserted,
        ordersUpserted: dbResult.ordersUpserted,
        touchpointsCreated: dbResult.touchpointsCreated,
        conversionsForwarded,
      },
    });

    return {
      ...dbResult,
      conversionsForwarded,
    };
  }

  private resolveOrderTouchpoints(
    item: IngestOrderItem,
    orderedAtDate: Date,
    inferredSignal: { channel: string; platform: Platform | null },
    campaignMaps: ScopedEntityMaps,
    adMaps: ScopedEntityMaps,
  ): TouchpointInsertRecord[] {
    if (item.touchpoints && item.touchpoints.length > 0) {
      return item.touchpoints.map((tp, idx) => {
        const tpPlatform = tp.platform ?? null;
        const campaignId = this.resolveCampaignId(
          campaignMaps,
          tpPlatform,
          tp.campaignExternalId ?? null,
          item.utmCampaign,
        );
        return {
          channel: tp.channel,
          platform: tpPlatform,
          campaignId,
          adId: this.resolveAdId(adMaps, tpPlatform, campaignId, tp.adExternalId ?? null, item.utmContent ?? null),
          touchType: tp.touchType,
          touchedAt: new Date(tp.touchedAt),
          position: idx,
        };
      });
    }

    if (item.gclid || item.fbclid || item.utmSource) {
      const campaignId = this.resolveCampaignId(
        campaignMaps,
        inferredSignal.platform,
        null,
        item.utmCampaign,
      );
      return [
        {
          channel: inferredSignal.channel,
          platform: inferredSignal.platform,
          campaignId,
          adId: this.resolveAdId(
            adMaps,
            inferredSignal.platform,
            campaignId,
            null,
            item.utmContent ?? null,
          ),
          touchType: 'CLICK',
          touchedAt: orderedAtDate,
          position: 0,
        },
      ];
    }

    return [];
  }

  async ingestLeads(
    body: IngestWebsiteLeadsRequest,
    ctx: RequestContext,
  ): Promise<IngestWebsiteLeadsResponse> {
    const campaignMaps = await this.repo.findCampaignMaps();
    const dedup = new Map<string, WebsiteLeadUpsertRecord>();
    const googleForwardEvents: ServerConversionEventItem[] = [];
    const metaForwardEvents: ServerConversionEventItem[] = [];

    for (const item of body.leads as readonly IngestWebsiteLeadItem[]) {
      const sha256Email = item.email ? normalizeAndHashEmail(item.email) : null;
      const sha256Phone = item.phone ? normalizeAndHashPhone(item.phone) : null;
      const inferred = inferPlatformFromSignals({
        explicitPlatform: item.platform,
        gclid: item.gclid,
        fbclid: item.fbclid,
        utmSource: item.utmSource,
        source: item.source,
      });

      const leadPlatform = item.platform !== undefined ? item.platform : inferred.platform;
      const campaignId = this.resolveCampaignId(
        campaignMaps,
        leadPlatform,
        item.campaignExternalId,
        item.utmCampaign,
      );

      dedup.set(item.externalId, {
        externalId: item.externalId,
        submittedAt: new Date(item.submittedAt),
        formName: item.formName,
        source: item.source ?? inferred.channel,
        platform: item.platform !== undefined ? item.platform : inferred.platform,
        campaignId,
        estimatedValueMicros: parseMicros(item.estimatedValueMicros),
        currency: item.currency,
        utmSource: item.utmSource ?? null,
        utmMedium: item.utmMedium ?? null,
        utmCampaign: item.utmCampaign ?? null,
        gclid: item.gclid ?? null,
        fbclid: item.fbclid ?? null,
        landingPage: item.landingPage ?? null,
        sha256Email,
        sha256Phone,
        attributes: item.attributes ?? null,
      });

      if (body.forwardConversions?.enabled) {
        const evt = this.buildForwardEvent({
          eventId: `lead:${item.externalId}`,
          eventName: 'Lead',
          eventTime: item.submittedAt,
          valueMicros: item.estimatedValueMicros,
          currency: item.currency,
          gclid: item.gclid,
          fbclid: item.fbclid,
          email: item.email,
          phone: item.phone,
          landingPage: item.landingPage,
          config: body.forwardConversions,
        });
        if (item.gclid || item.email || item.phone) {
          googleForwardEvents.push(evt);
        }
        if (item.fbclid || body.forwardConversions.fbp || item.email || item.phone) {
          metaForwardEvents.push(evt);
        }
      }
    }

    const leadsUpserted = await this.repo.bulkUpsertWebsiteLeads(Array.from(dedup.values()));

    const conversionsForwarded = await this.forwardBatchConversions(
      body.forwardConversions,
      googleForwardEvents,
      metaForwardEvents,
      ctx,
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'webhook.leads_ingest',
      entityType: 'WEBSITE_LEAD',
      entityId: null,
      platform: null,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { leadsUpserted, conversionsForwarded },
    });

    return { leadsUpserted, conversionsForwarded };
  }

  async listWebsiteLeads(query: WebsiteLeadsQuery): Promise<WebsiteLeadsListResponse> {
    const { items, nextCursor } = await this.repo.listWebsiteLeads(query);
    return {
      data: items.map(mapWebsiteLead),
      nextCursor,
    };
  }

  async updateOrderStatus(
    externalId: string,
    body: UpdateOrderStatusRequest,
    ctx: RequestContext,
  ): Promise<UpdateOrderStatusResponse> {
    const existing = await this.repo.findOrderByExternalId(externalId);
    if (!existing) {
      throw new NotFoundError(`Order ${externalId} was not found.`);
    }

    const baseGross =
      existing.grossRevenueMicros > 0n
        ? existing.grossRevenueMicros
        : existing.revenueMicros + existing.refundedMicros;
    const refundedMicros =
      body.refundedMicros !== undefined
        ? parseMicros(body.refundedMicros)
        : body.status === 'REFUNDED'
          ? baseGross - existing.discountMicros + existing.shippingChargedMicros
          : existing.refundedMicros;

    const rawNet = baseGross - existing.discountMicros + existing.shippingChargedMicros - refundedMicros;
    const revenueMicros =
      body.status === 'CANCELLED' || body.status === 'FAILED'
        ? 0n
        : rawNet < 0n
          ? 0n
          : rawNet;
    const grossProfitMicros =
      body.status === 'CANCELLED' || body.status === 'FAILED'
        ? 0n
        : computeGrossProfitMicros(
            revenueMicros,
            existing.cogsMicros,
            existing.shippingCostMicros,
            existing.paymentFeeMicros,
          );

    const updated = await this.repo.updateOrderStatus({
      externalId,
      status: body.status,
      refundedMicros: refundedMicros < 0n ? 0n : refundedMicros,
      revenueMicros,
      grossProfitMicros,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'webhook.order_status_update',
      entityType: 'ORDER',
      entityId: updated.id,
      platform: null,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      before: {
        status: existing.status,
        revenueMicros: existing.revenueMicros.toString(),
        refundedMicros: existing.refundedMicros.toString(),
      },
      after: {
        status: updated.status,
        revenueMicros: updated.revenueMicros.toString(),
        refundedMicros: updated.refundedMicros.toString(),
        grossProfitMicros: updated.grossProfitMicros.toString(),
        reason: body.reason ?? null,
      },
    });

    return {
      externalId: updated.externalId,
      status: updated.status,
      revenueMicros: updated.revenueMicros.toString(),
      refundedMicros: updated.refundedMicros.toString(),
      grossProfitMicros: updated.grossProfitMicros.toString(),
    };
  }

  async listProducts(): Promise<ProductsListResponse> {
    const products = await this.repo.listProducts();
    return {
      data: products.map(mapProductDto),
    };
  }

  async upsertProductsCogs(
    body: UpsertProductsCogsRequest,
    ctx: RequestContext,
  ): Promise<UpsertProductsCogsResponse> {
    const saved = await this.repo.upsertProductsCogs(body.products);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'products.cogs_upsert',
      entityType: 'PRODUCT',
      entityId: null,
      platform: null,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: {
        upserted: saved.length,
        skus: saved.map((p) => p.sku).slice(0, 50),
      },
    });

    return {
      upserted: saved.length,
      products: saved.map(mapProductDto),
    };
  }
}

function mapProductDto(p: Product): ProductDto {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    currency: p.currency,
    priceMicros: p.priceMicros.toString(),
    unitCogsMicros: p.unitCogsMicros.toString(),
    stockQuantity: p.stockQuantity,
    category: p.category,
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}
