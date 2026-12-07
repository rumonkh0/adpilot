import {
  AudienceItem,
  AudiencesListResponse,
  ConversionTrackerItem,
  ConversionTrackersListResponse,
  CreateConversionTrackerRequest,
  CreateCustomAudienceRequest,
  CreateExperimentRequest,
  CreateExtensionRequest,
  CreateLookalikeAudienceRequest,
  DbMode,
  ExperimentItem,
  ExperimentsListResponse,
  ExtensionItem,
  ExtensionsListResponse,
  KeywordIdeasRequest,
  KeywordIdeasResponse,
  LeadItemDto,
  LeadsListResponse,
  MediaAssetItem,
  MediaAssetsListResponse,
  parseMicros,
  ProductCatalogItem,
  ProductCatalogsListResponse,
  PromotablePagesResponse,
  PublishCreativeRequest,
  PublishCreativeResponse,
  SendConversionEventsRequest,
  SendConversionEventsResponse,
  TargetingSearchQuery,
  TargetingSearchResponse,
  UploadAudienceMembersRequest,
  UploadMediaRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  AdExtension,
  Audience,
  ConversionTracker,
  Experiment,
  LeadItem,
  MediaAsset,
  Prisma,
  ProductCatalog,
} from '@prisma/client';
import {
  normalizeAndHashEmail,
  normalizeAndHashPhone,
  sha256Hex,
} from '../../common/crypto/pii-hash';
import {
  NotFoundError,
  PlatformValidationError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { CreativeTypeDomain, HashedServerConversionEvent } from '../../domain';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { PlatformOpsRepository } from './platform-ops.repository';

function mapMediaAsset(m: MediaAsset): MediaAssetItem {
  return {
    id: m.id,
    accountId: m.accountId,
    platform: m.platform,
    externalId: m.externalId,
    kind: m.kind,
    name: m.name,
    mimeType: m.mimeType,
    sizeBytes: m.sizeBytes,
    sha256: m.sha256,
    url: m.url,
    thumbnailUrl: m.thumbnailUrl,
    createdAt: m.createdAt.toISOString(),
  };
}

function mapAudience(a: Audience): AudienceItem {
  return {
    id: a.id,
    accountId: a.accountId,
    platform: a.platform,
    externalId: a.externalId,
    name: a.name,
    kind: a.kind,
    description: a.description,
    sourceAudienceId: a.sourceAudienceId,
    lookalikeSpec:
      typeof a.lookalikeSpec === 'object' && a.lookalikeSpec !== null
        ? (a.lookalikeSpec as Record<string, unknown>)
        : null,
    memberCount: a.memberCount,
    status: a.status,
    createdAt: a.createdAt.toISOString(),
  };
}

function mapTracker(t: ConversionTracker): ConversionTrackerItem {
  return {
    id: t.id,
    accountId: t.accountId,
    platform: t.platform,
    externalId: t.externalId,
    name: t.name,
    kind: t.kind,
    category: t.category,
    config:
      typeof t.config === 'object' && t.config !== null
        ? (t.config as Record<string, unknown>)
        : null,
    status: t.status,
    createdAt: t.createdAt.toISOString(),
  };
}

function mapExtension(e: AdExtension): ExtensionItem {
  return {
    id: e.id,
    accountId: e.accountId,
    campaignId: e.campaignId,
    platform: e.platform,
    externalId: e.externalId,
    kind: e.kind,
    name: e.name,
    spec:
      typeof e.spec === 'object' && e.spec !== null ? (e.spec as Record<string, unknown>) : {},
    status: e.status,
    createdAt: e.createdAt.toISOString(),
  };
}

function mapLead(l: LeadItem): LeadItemDto {
  const rawFields = Array.isArray(l.fieldData)
    ? (l.fieldData as Array<{ name?: string; values?: string[] }>)
    : [];
  return {
    id: l.id,
    extensionId: l.extensionId,
    platform: l.platform,
    externalId: l.externalId,
    submittedAt: l.submittedAt.toISOString(),
    fieldData: rawFields.map((f) => ({
      name: String(f.name ?? 'field'),
      values: Array.isArray(f.values) ? f.values.map(String) : [],
    })),
    campaignId: l.campaignId,
    adId: l.adId,
  };
}

function mapCatalog(c: ProductCatalog): ProductCatalogItem {
  return {
    id: c.id,
    accountId: c.accountId,
    platform: c.platform,
    externalId: c.externalId,
    name: c.name,
    itemCount: c.itemCount,
    productSets: Array.isArray(c.productSets)
      ? (c.productSets as Array<Record<string, unknown>>)
      : null,
  };
}

function mapExperiment(e: Experiment): ExperimentItem {
  return {
    id: e.id,
    accountId: e.accountId,
    platform: e.platform,
    externalId: e.externalId,
    name: e.name,
    status: e.status,
    controlCampaignId: e.controlCampaignId,
    treatmentCampaignId: e.treatmentCampaignId,
    trafficSplitPct: e.trafficSplitPct,
    startDate: e.startDate ? e.startDate.toISOString().slice(0, 10) : null,
    endDate: e.endDate ? e.endDate.toISOString().slice(0, 10) : null,
    hypothesis: e.hypothesis,
    createdAt: e.createdAt.toISOString(),
  };
}

@Injectable()
export class PlatformOpsService {
  constructor(
    private readonly repo: PlatformOpsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  // ───────────────────────── 1. MEDIA & CREATIVE PUBLISHING ─────────────────────────

  async listMedia(filters: { accountId?: string; kind?: string }): Promise<MediaAssetsListResponse> {
    const items = await this.repo.listMediaAssets(filters);
    return { data: items.map(mapMediaAsset) };
  }

  async uploadMedia(body: UploadMediaRequest, ctx: RequestContext): Promise<MediaAssetItem> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const rawBytes = body.contentBase64 ? Buffer.from(body.contentBase64, 'base64') : null;
    const sizeBytes = rawBytes ? rawBytes.byteLength : 0;
    const sha256 = rawBytes ? sha256Hex(rawBytes) : sha256Hex(body.sourceUrl ?? body.name);

    const saved = await this.writeExecutor.run({
      action: 'media.upload',
      entity: {
        entityType: 'MEDIA_ASSET',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const uploaded = await adapter.uploadMediaAsset({
          accountExternalId: account.externalId,
          kind: body.kind,
          name: body.name,
          mimeType: body.mimeType,
          contentBase64: body.contentBase64,
          sourceUrl: body.sourceUrl,
        });

        return this.repo.upsertMediaAsset({
          accountId: account.id,
          platform: account.platform,
          externalId: uploaded.externalId,
          kind: body.kind,
          name: body.name,
          mimeType: body.mimeType,
          sizeBytes,
          sha256,
          url: uploaded.url ?? null,
          thumbnailUrl: uploaded.thumbnailUrl ?? null,
        });
      },
      resolveSuccessEntity: (asset) => ({ entityId: asset.id }),
      after: (asset) => ({
        id: asset.id,
        externalId: asset.externalId,
        kind: asset.kind,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        sha256: asset.sha256,
      }),
    });

    return mapMediaAsset(saved);
  }

  async publishCreative(
    creativeId: string,
    body: PublishCreativeRequest,
    ctx: RequestContext,
  ): Promise<PublishCreativeResponse> {
    const creative = await this.repo.findCreativeWithAccount(creativeId);
    if (!creative) {
      throw new NotFoundError(`Creative ${creativeId} was not found.`);
    }

    let mediaExternalId: string | null = null;
    let mediaUrl: string | null = creative.mediaUrl;
    if (body.mediaAssetId) {
      const mediaAsset = await this.repo.findMediaAssetById(body.mediaAssetId);
      if (!mediaAsset || mediaAsset.accountId !== creative.accountId) {
        throw new NotFoundError(`MediaAsset ${body.mediaAssetId} not found for this account.`);
      }
      mediaExternalId = mediaAsset.externalId;
      if (mediaAsset.url) mediaUrl = mediaAsset.url;
    }

    return this.writeExecutor.run({
      action: 'creative.publish',
      entity: {
        entityType: 'CREATIVE',
        entityId: creative.id,
        platform: creative.platform,
        mode: creative.account.connection.mode as DbMode,
      },
      ctx,
      before: { externalId: creative.externalId },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(creative.account.connection);
        const ref = await adapter.publishCreative({
          accountExternalId: creative.account.externalId,
          type: creative.type as CreativeTypeDomain,
          name: creative.name,
          headline: creative.headline,
          body: creative.body,
          callToAction: creative.callToAction,
          landingUrl: creative.landingUrl,
          mediaExternalId,
          mediaUrl,
          pageId: body.pageId ?? null,
          productSetId: body.productSetId ?? null,
          assets: Array.isArray(creative.assets)
            ? (creative.assets as Array<Record<string, unknown>>)
            : null,
        });

        await this.repo.updateCreativePublished(creative.id, ref.externalId, mediaUrl);

        return {
          creativeId: creative.id,
          externalId: ref.externalId,
          platform: creative.platform,
        };
      },
      after: (res) => ({ externalId: res.externalId, mediaAssetId: body.mediaAssetId ?? null }),
    });
  }

  // ───────────────────────── 2. AUDIENCES & CUSTOMER MATCH ─────────────────────────

  async listAudiences(accountId?: string, syncFromPlatform = false): Promise<AudiencesListResponse> {
    if (syncFromPlatform && accountId) {
      const account = await this.repo.findAccountWithConnection(accountId);
      if (account) {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const remote = await adapter.listAudiences(account.externalId);
        for (const a of remote) {
          await this.repo.upsertAudience({
            accountId: account.id,
            platform: account.platform,
            externalId: a.externalId,
            name: a.name,
            kind: a.kind,
            description: a.description ?? null,
            memberCount: a.memberCount,
          });
        }
      }
    }

    const items = await this.repo.listAudiences(accountId);
    return { data: items.map(mapAudience) };
  }

  async createCustomAudience(
    body: CreateCustomAudienceRequest,
    ctx: RequestContext,
  ): Promise<AudienceItem> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const saved = await this.writeExecutor.run({
      action: 'audience.create',
      entity: {
        entityType: 'AUDIENCE',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const createdRemote = await adapter.createCustomAudience({
          accountExternalId: account.externalId,
          name: body.name,
          kind: body.kind,
          description: body.description,
          retentionDays: body.retentionDays,
          rule: body.rule,
        });

        return this.repo.upsertAudience({
          accountId: account.id,
          platform: account.platform,
          externalId: createdRemote.externalId,
          name: body.name,
          kind: body.kind,
          description: body.description ?? null,
          memberCount: createdRemote.memberCount,
        });
      },
      resolveSuccessEntity: (aud) => ({ entityId: aud.id }),
      after: (aud) => ({
        id: aud.id,
        externalId: aud.externalId,
        name: aud.name,
        kind: aud.kind,
      }),
    });

    return mapAudience(saved);
  }

  async uploadAudienceMembers(
    audienceId: string,
    body: UploadAudienceMembersRequest,
    ctx: RequestContext,
  ) {
    const audience = await this.repo.findAudienceWithAccount(audienceId);
    if (!audience) {
      throw new NotFoundError(`Audience ${audienceId} was not found.`);
    }
    if (body.emails.length === 0 && body.phones.length === 0) {
      throw new ValidationError('Provide at least one email or phone number to upload.');
    }

    // Strictly normalize and SHA-256 hash PII BEFORE calling any adapter or logging!
    const sha256Emails = body.emails.map(normalizeAndHashEmail);
    const sha256Phones = body.phones.map(normalizeAndHashPhone);

    const { updated, uploaded } = await this.writeExecutor.run({
      action: 'audience.members_upload',
      entity: {
        entityType: 'AUDIENCE',
        entityId: audience.id,
        platform: audience.platform,
        mode: audience.account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(audience.account.connection);
        const res = await adapter.uploadAudienceMembers({
          accountExternalId: audience.account.externalId,
          audienceExternalId: audience.externalId,
          sha256Emails,
          sha256Phones,
          consent: body.consent,
        });

        const updatedAudience = await this.repo.incrementAudienceMemberCount(
          audience.id,
          res.uploaded,
        );
        return { updated: updatedAudience, uploaded: res.uploaded };
      },
      // Zero raw PII in audit_log: record counts only!
      after: (res) => ({
        uploaded: res.uploaded,
        hashedEmailsCount: sha256Emails.length,
        hashedPhonesCount: sha256Phones.length,
        memberCount: res.updated.memberCount,
      }),
    });

    return {
      audienceId: updated.id,
      uploaded,
      memberCount: updated.memberCount,
    };
  }

  async createLookalikeAudience(
    body: CreateLookalikeAudienceRequest,
    ctx: RequestContext,
  ): Promise<AudienceItem> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }
    const source = await this.repo.findAudienceWithAccount(body.sourceAudienceId);
    if (!source || source.accountId !== account.id) {
      throw new NotFoundError(`Source audience ${body.sourceAudienceId} not found on this account.`);
    }

    const lookalikeSpec = { country: body.country.toUpperCase(), ratio: body.ratio };
    const saved = await this.writeExecutor.run({
      action: 'audience.lookalike_create',
      entity: {
        entityType: 'AUDIENCE',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const createdRemote = await adapter.createLookalikeAudience({
          accountExternalId: account.externalId,
          sourceAudienceExternalId: source.externalId,
          name: body.name,
          country: body.country.toUpperCase(),
          ratio: body.ratio,
        });

        return this.repo.upsertAudience({
          accountId: account.id,
          platform: account.platform,
          externalId: createdRemote.externalId,
          name: body.name,
          kind: 'LOOKALIKE',
          description: createdRemote.description ?? null,
          sourceAudienceId: source.id,
          lookalikeSpec: lookalikeSpec as Prisma.InputJsonValue,
          memberCount: createdRemote.memberCount,
        });
      },
      resolveSuccessEntity: (aud) => ({ entityId: aud.id }),
      after: (aud) => ({
        id: aud.id,
        externalId: aud.externalId,
        sourceAudienceId: source.id,
        lookalikeSpec,
      }),
    });

    return mapAudience(saved);
  }

  // ───────────────────────── 3. PIXELS, CONVERSIONS & CAPI ─────────────────────────

  async listTrackers(
    accountId?: string,
    syncFromPlatform = false,
  ): Promise<ConversionTrackersListResponse> {
    if (syncFromPlatform && accountId) {
      const account = await this.repo.findAccountWithConnection(accountId);
      if (account) {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const remote = await adapter.listConversionTrackers(account.externalId);
        for (const t of remote) {
          await this.repo.upsertConversionTracker({
            accountId: account.id,
            platform: account.platform,
            externalId: t.externalId,
            name: t.name,
            kind: t.kind,
            category: t.category ?? null,
          });
        }
      }
    }

    const items = await this.repo.listConversionTrackers(accountId);
    return { data: items.map(mapTracker) };
  }

  async createTracker(
    body: CreateConversionTrackerRequest,
    ctx: RequestContext,
  ): Promise<ConversionTrackerItem> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const saved = await this.writeExecutor.run({
      action: 'conversion_tracker.create',
      entity: {
        entityType: 'CONVERSION_TRACKER',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const createdRemote = await adapter.createConversionTracker({
          accountExternalId: account.externalId,
          name: body.name,
          kind: body.kind,
          category: body.category,
          rule: body.rule,
        });

        return this.repo.upsertConversionTracker({
          accountId: account.id,
          platform: account.platform,
          externalId: createdRemote.externalId,
          name: body.name,
          kind: createdRemote.kind,
          category: body.category,
          config: body.rule ? (body.rule as Prisma.InputJsonValue) : undefined,
        });
      },
      resolveSuccessEntity: (tracker) => ({ entityId: tracker.id }),
      after: (tracker) => ({
        id: tracker.id,
        externalId: tracker.externalId,
        kind: tracker.kind,
        name: tracker.name,
      }),
    });

    return mapTracker(saved);
  }

  async sendConversionEvents(
    body: SendConversionEventsRequest,
    ctx: RequestContext,
  ): Promise<SendConversionEventsResponse> {
    const tracker = await this.repo.findTrackerWithAccount(body.trackerId);
    if (!tracker) {
      throw new NotFoundError(`ConversionTracker ${body.trackerId} was not found.`);
    }
    if (tracker.platform === 'META' && tracker.kind === 'CUSTOM_CONVERSION') {
      throw new ValidationError(
        'Meta Conversions API events must be sent to a Meta Pixel (kind=PIXEL), not a Custom Conversion.',
      );
    }

    const candidateKeys = body.events.map((ev) => `${tracker.id}:${ev.eventId}`);
    const existingKeys = await this.repo.findExistingEventDedupeKeys(candidateKeys);

    const seenInBatch = new Set<string>();
    const freshEventIndexes: number[] = [];
    const freshEvents = body.events.filter((ev, index) => {
      const key = `${tracker.id}:${ev.eventId}`;
      if (existingKeys.has(key) || seenInBatch.has(key)) return false;
      seenInBatch.add(key);
      freshEventIndexes.push(index);
      return true;
    });

    const deduplicatedSkipped = body.events.length - freshEvents.length;
    if (freshEvents.length === 0) {
      return { sent: 0, deduplicatedSkipped };
    }

    // Hash all PII before handing off to platform adapter
    const hashedPayload: HashedServerConversionEvent[] = freshEvents.map((ev) => ({
      eventId: ev.eventId,
      eventName: ev.eventName,
      eventTimeIso: ev.eventTime,
      valueMicros: parseMicros(ev.valueMicros),
      currency: ev.currency,
      orderId: ev.orderId,
      gclid: ev.gclid,
      fbclid: ev.fbclid,
      fbp: ev.fbp,
      sha256Email: ev.email ? normalizeAndHashEmail(ev.email) : undefined,
      sha256Phone: ev.phone ? normalizeAndHashPhone(ev.phone) : undefined,
      clientIpAddress: ev.clientIpAddress,
      clientUserAgent: ev.clientUserAgent,
      eventSourceUrl: ev.eventSourceUrl,
      consent: ev.consent,
    }));

    return this.writeExecutor.run({
      action: 'conversion_events.send',
      entity: {
        entityType: 'CONVERSION_TRACKER',
        entityId: tracker.id,
        platform: tracker.platform,
        mode: tracker.account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(tracker.account.connection);
        const { received, failedIndices } = await adapter.sendConversionEvents({
          accountExternalId: tracker.account.externalId,
          trackerExternalId: tracker.externalId,
          events: hashedPayload,
        });

        const failedByIndex = new Map<number, string>(
          (failedIndices ?? []).map((f) => [f.index, f.message]),
        );
        const acceptedIndicesKnown = received === freshEvents.length - failedByIndex.size;

        await this.repo.createConversionEventLogs(
          freshEvents.map((ev, idx) => {
            const failureMessage = failedByIndex.get(idx);
            return {
              trackerId: tracker.id,
              platform: tracker.platform,
              dedupeKey: `${tracker.id}:${ev.eventId}`,
              eventName: ev.eventName,
              eventTime: new Date(ev.eventTime),
              valueMicros: parseMicros(ev.valueMicros),
              currency: ev.currency,
              clickId: ev.gclid ?? ev.fbclid ?? null,
              orderId: ev.orderId ?? null,
              status: failureMessage ? 'FAILED' : acceptedIndicesKnown ? 'SENT' : 'UNKNOWN',
              rawResponse: failureMessage
                ? { error: failureMessage }
                : acceptedIndicesKnown ? null : { received, submitted: freshEvents.length },
            };
          }),
        );

        const failures = Array.from(failedByIndex, ([index, message]) => ({
          index: freshEventIndexes[index]!,
          message,
        }));
        const result = {
          sent: received,
          deduplicatedSkipped,
          ...(failures.length > 0 ? { failures } : {}),
        };
        if (received === 0 && failures.length > 0) {
          throw new PlatformValidationError(
            'The ad platform rejected all submitted conversion events.',
            result,
          );
        }
        return result;
      },
      failedAfter: (err) => {
        const details = err instanceof PlatformValidationError ? err.details : undefined;
        if (!Array.isArray(details?.['failures'])) return undefined;
        return {
          trackerId: tracker.id,
          sent: details['sent'],
          deduplicatedSkipped,
          failed: details['failures'].length,
        };
      },
      after: (res) => ({
        trackerId: tracker.id,
        sent: res.sent,
        deduplicatedSkipped: res.deduplicatedSkipped,
        ...(res.failures ? { failed: res.failures.length } : {}),
      }),
    });
  }

  // ───────────────────────── 4. DISCOVERY & KEYWORD PLANNER ─────────────────────────

  async searchTargeting(query: TargetingSearchQuery): Promise<TargetingSearchResponse> {
    const account = await this.repo.findAccountWithConnection(query.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${query.accountId} was not found.`);
    }

    const adapter = this.adapterResolver.forConnection(account.connection);
    const items = await adapter.searchTargetingOptions({
      accountExternalId: account.externalId,
      query: query.q,
      type: query.type,
    });

    return {
      data: items.map((i) => ({
        id: i.id,
        name: i.name,
        type: i.type,
        audienceSizeLower: i.audienceSizeLower,
        audienceSizeUpper: i.audienceSizeUpper,
        ...(i.path ? { path: [...i.path] } : {}),
      })),
    };
  }

  async generateKeywordIdeas(body: KeywordIdeasRequest): Promise<KeywordIdeasResponse> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const adapter = this.adapterResolver.forConnection(account.connection);
    const ideas = await adapter.generateKeywordIdeas({
      accountExternalId: account.externalId,
      currency: account.currency,
      seedKeywords: body.seedKeywords,
      pageUrl: body.pageUrl,
      languageId: body.languageId,
      geoTargetIds: body.geoTargetIds,
    });

    return {
      data: ideas.map((i) => ({
        text: i.text,
        avgMonthlySearches: i.avgMonthlySearches,
        competition: i.competition,
        lowTopOfPageBidMicros: i.lowTopOfPageBidMicros.toString(),
        highTopOfPageBidMicros: i.highTopOfPageBidMicros.toString(),
        currency: i.currency,
      })),
    };
  }

  async listPromotablePages(accountId: string): Promise<PromotablePagesResponse> {
    const account = await this.repo.findAccountWithConnection(accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${accountId} was not found.`);
    }

    const adapter = this.adapterResolver.forConnection(account.connection);
    const pages = await adapter.listPromotablePages(account.externalId);

    return {
      data: pages.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category ?? null,
        instagramActorId: p.instagramActorId ?? null,
      })),
    };
  }

  // ───────────────────────── 5. EXTENSIONS, LEADS, CATALOGS & EXPERIMENTS ─────────────────────────

  async listExtensions(filters: {
    accountId?: string;
    campaignId?: string;
  }): Promise<ExtensionsListResponse> {
    const items = await this.repo.listExtensions(filters);
    return { data: items.map(mapExtension) };
  }

  async createExtension(
    body: CreateExtensionRequest,
    ctx: RequestContext,
  ): Promise<ExtensionItem> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    let campaignExternalId: string | undefined;
    if (body.campaignId) {
      const campaign = await this.repo.findCampaignById(body.campaignId);
      if (!campaign || campaign.accountId !== account.id) {
        throw new NotFoundError(`Campaign ${body.campaignId} not found on this account.`);
      }
      campaignExternalId = campaign.externalId;
    }

    const saved = await this.writeExecutor.run({
      action: 'extension.create',
      entity: {
        entityType: 'AD_EXTENSION',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const ref = await adapter.createExtension({
          accountExternalId: account.externalId,
          campaignExternalId,
          kind: body.kind,
          name: body.name,
          spec: body.spec,
        });

        return this.repo.createExtension({
          accountId: account.id,
          campaignId: body.campaignId ?? null,
          platform: account.platform,
          externalId: ref.externalId,
          kind: body.kind,
          name: body.name,
          spec: body.spec as Prisma.InputJsonValue,
        });
      },
      resolveSuccessEntity: (ext) => ({ entityId: ext.id }),
      after: (ext) => ({
        id: ext.id,
        externalId: ext.externalId,
        kind: ext.kind,
        name: ext.name,
      }),
    });

    return mapExtension(saved);
  }

  async syncLeads(extensionId: string, ctx: RequestContext) {
    const ext = await this.repo.findExtensionWithAccount(extensionId);
    if (!ext) {
      throw new NotFoundError(`AdExtension ${extensionId} was not found.`);
    }

    return this.writeExecutor.run({
      action: 'extension.sync_leads',
      entity: {
        entityType: 'AD_EXTENSION',
        entityId: ext.id,
        platform: ext.platform,
        mode: ext.account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(ext.account.connection);
        const remoteLeads = await adapter.fetchLeads(ext.account.externalId, ext.externalId);
        const adExtIds = Array.from(
          new Set(
            remoteLeads
              .map((l) => l.adExternalId)
              .filter((v): v is string => typeof v === 'string' && v.length > 0),
          ),
        );
        const adIdByExternalId = await this.repo.findAdIdsByExternalIds(ext.accountId, adExtIds);

        const saved = await this.repo.upsertLeadItems(
          ext.id,
          ext.platform,
          remoteLeads.map((l) => ({
            externalId: l.externalId,
            submittedAt: new Date(l.submittedAtIso),
            fieldData: l.fieldData as unknown as Prisma.InputJsonValue,
            campaignId: ext.campaignId,
            adId: l.adExternalId ? (adIdByExternalId.get(l.adExternalId) ?? null) : null,
          })),
        );

        return {
          extensionId: ext.id,
          synced: saved.length,
          data: saved.map(mapLead),
        };
      },
      after: (res) => ({ extensionId: ext.id, syncedCount: res.synced }),
    });
  }

  async listLeads(extensionId?: string): Promise<LeadsListResponse> {
    const rows = await this.repo.listLeads(extensionId);
    return { data: rows.map(mapLead) };
  }

  async listCatalogs(
    accountId?: string,
    syncFromPlatform = false,
  ): Promise<ProductCatalogsListResponse> {
    if (syncFromPlatform && accountId) {
      const account = await this.repo.findAccountWithConnection(accountId);
      if (account) {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const remote = await adapter.listProductCatalogs(account.externalId);
        for (const c of remote) {
          await this.repo.upsertCatalog({
            accountId: account.id,
            platform: account.platform,
            externalId: c.externalId,
            name: c.name,
            itemCount: c.itemCount,
            productSets: c.productSets as unknown as Prisma.InputJsonValue,
          });
        }
      }
    }

    const rows = await this.repo.listCatalogs(accountId);
    return { data: rows.map(mapCatalog) };
  }

  async listExperiments(accountId?: string): Promise<ExperimentsListResponse> {
    const rows = await this.repo.listExperiments(accountId);
    return { data: rows.map(mapExperiment) };
  }

  async createExperiment(
    body: CreateExperimentRequest,
    ctx: RequestContext,
  ): Promise<ExperimentItem> {
    if (body.controlCampaignId === body.treatmentCampaignId) {
      throw new ValidationError('controlCampaignId and treatmentCampaignId must be distinct.');
    }

    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const [control, treatment] = await Promise.all([
      this.repo.findCampaignById(body.controlCampaignId),
      this.repo.findCampaignById(body.treatmentCampaignId),
    ]);
    if (!control || control.accountId !== account.id) {
      throw new NotFoundError(`Control campaign ${body.controlCampaignId} not found on this account.`);
    }
    if (!treatment || treatment.accountId !== account.id) {
      throw new NotFoundError(
        `Treatment campaign ${body.treatmentCampaignId} not found on this account.`,
      );
    }

    const saved = await this.writeExecutor.run({
      action: 'experiment.create',
      entity: {
        entityType: 'EXPERIMENT',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(account.connection);
        const ref = await adapter.createExperiment({
          accountExternalId: account.externalId,
          name: body.name,
          controlCampaignExternalId: control.externalId,
          treatmentCampaignExternalId: treatment.externalId,
          trafficSplitPct: body.trafficSplitPct,
          startDate: body.startDate,
          endDate: body.endDate,
          hypothesis: body.hypothesis,
        });

        return this.repo.createExperiment({
          accountId: account.id,
          platform: account.platform,
          externalId: ref.externalId,
          name: body.name,
          controlCampaignId: control.id,
          treatmentCampaignId: treatment.id,
          trafficSplitPct: body.trafficSplitPct,
          startDate: body.startDate ? new Date(body.startDate) : null,
          endDate: body.endDate ? new Date(body.endDate) : null,
          hypothesis: body.hypothesis ?? null,
        });
      },
      resolveSuccessEntity: (exp) => ({ entityId: exp.id }),
      after: (exp) => ({
        id: exp.id,
        externalId: exp.externalId,
        status: exp.status,
        trafficSplitPct: exp.trafficSplitPct,
      }),
    });

    return mapExperiment(saved);
  }
}
