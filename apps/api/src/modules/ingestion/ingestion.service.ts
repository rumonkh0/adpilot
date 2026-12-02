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
  ServerConversionEventItem,
  WebsiteLeadDto,
  WebsiteLeadsListResponse,
  WebsiteLeadsQuery,
} from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { WebsiteLead } from '@prisma/client';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { normalizeAndHashEmail, normalizeAndHashPhone } from '../../common/crypto/pii-hash';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { AuditService } from '../audit/audit.service';
import { PlatformOpsService } from '../platform-ops/platform-ops.service';
import {
  CustomerUpsertRecord,
  IngestionRepository,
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
    maps: { byExternalId: Map<string, string>; byNameLower: Map<string, string> },
    campaignExternalId?: string | null,
    utmCampaign?: string | null,
  ): string | null {
    if (campaignExternalId) {
      const byExt = maps.byExternalId.get(campaignExternalId);
      if (byExt) return byExt;
    }
    if (utmCampaign) {
      const byName = maps.byNameLower.get(utmCampaign.trim().toLowerCase());
      if (byName) return byName;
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

    const campaignMaps = await this.repo.findCampaignMaps();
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
      );

      orderMap.set(item.externalId, {
        externalId: item.externalId,
        customerExternalId: resolvedCustomerExtId,
        orderedAt: orderedAtDate,
        revenueMicros: parseMicros(item.revenueMicros),
        currency: item.currency,
        isNewCustomer: computedIsNew,
        utmSource: item.utmSource ?? null,
        utmMedium: item.utmMedium ?? null,
        utmCampaign: item.utmCampaign ?? null,
        utmContent: item.utmContent ?? null,
        utmTerm: item.utmTerm ?? null,
        gclid: item.gclid ?? null,
        fbclid: item.fbclid ?? null,
        landingPage: item.landingPage ?? null,
        touchpoints,
      });

      if (body.forwardConversions?.enabled) {
        const evt = this.buildForwardEvent({
          eventId: `order:${item.externalId}`,
          eventName: 'Purchase',
          eventTime: item.orderedAt,
          valueMicros: item.revenueMicros,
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
    campaignMaps: { byExternalId: Map<string, string>; byNameLower: Map<string, string> },
  ): TouchpointInsertRecord[] {
    if (item.touchpoints && item.touchpoints.length > 0) {
      return item.touchpoints.map((tp, idx) => ({
        channel: tp.channel,
        platform: tp.platform ?? null,
        campaignId: this.resolveCampaignId(campaignMaps, tp.campaignExternalId ?? null, item.utmCampaign),
        touchType: tp.touchType,
        touchedAt: new Date(tp.touchedAt),
        position: idx,
      }));
    }

    if (item.gclid || item.fbclid || item.utmSource) {
      return [
        {
          channel: inferredSignal.channel,
          platform: inferredSignal.platform,
          campaignId: this.resolveCampaignId(campaignMaps, null, item.utmCampaign),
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

      const campaignId = this.resolveCampaignId(
        campaignMaps,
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
}
