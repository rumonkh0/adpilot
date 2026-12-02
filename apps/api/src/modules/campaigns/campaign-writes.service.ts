import {
  ActivateCampaignRequest,
  createMoney,
  DbMode,
  parseMicros,
  UpdateCampaignBiddingRequest,
  UpdateCampaignBudgetRequest,
  UpdateEntityStatusRequest,
  UpdateScheduleRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { NotFoundError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository } from './campaigns.repository';

@Injectable()
export class CampaignWritesService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly guardrailsService: GuardrailsService,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async getCampaign(id: string) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }
    return {
      id: campaign.id,
      accountId: campaign.accountId,
      platform: campaign.platform,
      externalId: campaign.externalId,
      name: campaign.name,
      objective: campaign.objective,
      channelType: campaign.channelType,
      status: campaign.status,
      currency: campaign.account.currency,
      dailyBudgetMicros: campaign.dailyBudgetMicros?.toString() ?? null,
      lifetimeBudgetMicros: campaign.lifetimeBudgetMicros?.toString() ?? null,
      adSchedule: campaign.adSchedule,
      platformConfig: campaign.platformConfig,
      biddingStrategy: campaign.biddingStrategy,
      adGroups: campaign.adGroups.map((g) => ({
        id: g.id,
        externalId: g.externalId,
        name: g.name,
        status: g.status,
        dailyBudgetMicros: g.dailyBudgetMicros?.toString() ?? null,
        lifetimeBudgetMicros: g.lifetimeBudgetMicros?.toString() ?? null,
        adSchedule: g.adSchedule,
        learningStatus: g.learningStatus,
      })),
      negativeKeywords: campaign.negativeKeywords.map((n) => ({
        id: n.id,
        text: n.text,
        matchType: n.matchType,
        source: n.source,
      })),
    };
  }

  async activateCampaign(id: string, body: ActivateCampaignRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'campaign.activate',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { status: campaign.status },
      guard: async () => {
        const check = await this.guardrailsService.evaluateActivation({
          accountId: campaign.accountId,
          platform: campaign.platform,
          confirm: body.confirm,
        });
        if (!check.passed) {
          return {
            passed: false,
            reason: check.reason ?? 'Activation confirmation required.',
            details: check.details,
            blockedAfter: { status: 'ACTIVE' },
          };
        }
        return { passed: true };
      },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
        await adapter.setStatus(
          {
            platform: campaign.platform,
            accountExternalId: campaign.account.externalId,
            entityType: 'CAMPAIGN',
            externalId: campaign.externalId,
          },
          'ACTIVE',
        );

        const updated = await this.repo.updateCampaignStatus(campaign.id, 'ACTIVE');
        await this.repo.markPublishedDraftsActivated(campaign.accountId, campaign.externalId);
        return { id: updated.id, status: updated.status };
      },
      after: (updated) => ({ status: updated.status }),
    });
  }

  async updateCampaignStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'status.update',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { status: campaign.status },
      guard: async () => {
        if (body.status !== 'ACTIVE') return { passed: true };
        const check = await this.guardrailsService.evaluateActivation({
          accountId: campaign.accountId,
          platform: campaign.platform,
          confirm: body.confirm,
        });
        if (!check.passed) {
          return {
            passed: false,
            reason: check.reason ?? 'Activation confirmation required.',
            details: check.details,
            blockedAfter: { status: body.status },
          };
        }
        return { passed: true };
      },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
        await adapter.setStatus(
          {
            platform: campaign.platform,
            accountExternalId: campaign.account.externalId,
            entityType: 'CAMPAIGN',
            externalId: campaign.externalId,
          },
          body.status,
        );

        const updated = await this.repo.updateCampaignStatus(campaign.id, body.status);
        return { id: updated.id, status: updated.status };
      },
      after: (updated) => ({ status: updated.status }),
    });
  }

  async updateCampaignBudget(id: string, body: UpdateCampaignBudgetRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const isLifetime = body.lifetimeBudgetMicros !== undefined;
    const budgetKind: 'DAILY' | 'LIFETIME' = isLifetime ? 'LIFETIME' : 'DAILY';
    const rawMicrosStr = isLifetime ? body.lifetimeBudgetMicros! : body.dailyBudgetMicros!;
    const proposedMicros = parseMicros(rawMicrosStr);
    const currentMicros = isLifetime
      ? campaign.lifetimeBudgetMicros
      : campaign.dailyBudgetMicros;

    return this.writeExecutor.run({
      action: 'budget.update',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: isLifetime
        ? { lifetimeBudgetMicros: campaign.lifetimeBudgetMicros }
        : { dailyBudgetMicros: campaign.dailyBudgetMicros },
      guard: async () => {
        const evalRes = await this.guardrailsService.evaluateBudget({
          accountId: campaign.accountId,
          accountCurrency: campaign.account.currency,
          platform: campaign.platform,
          currentBudgetMicros: currentMicros,
          proposedBudgetMicros: proposedMicros,
          proposedCurrency: body.currency,
          budgetKind,
        });
        if (!evalRes.passed) {
          return {
            passed: false,
            reason: evalRes.blockingReason ?? 'Budget change blocked by guardrail.',
            details: evalRes.blockingDetails,
            blockedBefore: {
              dailyBudgetMicros: campaign.dailyBudgetMicros,
              lifetimeBudgetMicros: campaign.lifetimeBudgetMicros,
            },
            blockedAfter: isLifetime
              ? { lifetimeBudgetMicros: proposedMicros }
              : { dailyBudgetMicros: proposedMicros },
          };
        }
        return { passed: true };
      },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
        await adapter.updateBudget(
          {
            platform: campaign.platform,
            accountExternalId: campaign.account.externalId,
            entityType: 'CAMPAIGN',
            externalId: campaign.externalId,
          },
          createMoney(proposedMicros, body.currency),
          budgetKind,
        );

        const updated = await this.repo.updateCampaignBudget(
          campaign.id,
          isLifetime
            ? { lifetimeBudgetMicros: proposedMicros }
            : { dailyBudgetMicros: proposedMicros },
        );

        return {
          id: updated.id,
          dailyBudgetMicros: updated.dailyBudgetMicros?.toString() ?? null,
          lifetimeBudgetMicros: updated.lifetimeBudgetMicros?.toString() ?? null,
          currency: campaign.account.currency,
        };
      },
      after: (updated) =>
        isLifetime
          ? { lifetimeBudgetMicros: updated.lifetimeBudgetMicros }
          : { dailyBudgetMicros: updated.dailyBudgetMicros },
    });
  }

  async updateCampaignSchedule(id: string, body: UpdateScheduleRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'schedule.update',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { adSchedule: campaign.adSchedule },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
        await adapter.updateSchedule(
          {
            platform: campaign.platform,
            accountExternalId: campaign.account.externalId,
            entityType: 'CAMPAIGN',
            externalId: campaign.externalId,
          },
          body.schedule,
        );

        const updated = await this.repo.updateCampaignSchedule(
          campaign.id,
          body.schedule as unknown as Prisma.InputJsonValue,
        );

        return { id: updated.id, adSchedule: updated.adSchedule };
      },
      after: (updated) => ({ adSchedule: updated.adSchedule }),
    });
  }

  async updateCampaignBidding(id: string, body: UpdateCampaignBiddingRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const existingCfg =
      typeof campaign.platformConfig === 'object' &&
      campaign.platformConfig !== null &&
      !Array.isArray(campaign.platformConfig)
        ? (campaign.platformConfig as Record<string, unknown>)
        : {};
    const existingBidding =
      typeof existingCfg['bidding'] === 'object' && existingCfg['bidding'] !== null
        ? (existingCfg['bidding'] as Record<string, unknown>)
        : {};
    const currentCpaMicros =
      typeof existingBidding['targetCpaMicros'] === 'string'
        ? parseMicros(existingBidding['targetCpaMicros'])
        : null;
    const proposedCpaMicros = body.targetCpaMicros ? parseMicros(body.targetCpaMicros) : undefined;

    const nextPlatformConfig: Record<string, unknown> = {
      ...existingCfg,
      bidding: {
        strategy: body.strategy,
        ...(proposedCpaMicros !== undefined
          ? { targetCpaMicros: proposedCpaMicros.toString() }
          : {}),
        ...(body.targetRoas !== undefined ? { targetRoas: body.targetRoas } : {}),
      },
    };

    return this.writeExecutor.run({
      action: 'bidding.update',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: {
        biddingStrategy: campaign.biddingStrategy,
        bidding: existingBidding,
      },
      guard: async () => {
        const evalRes = await this.guardrailsService.evaluateBidChange({
          accountId: campaign.accountId,
          accountCurrency: campaign.account.currency,
          platform: campaign.platform,
          proposedCurrency: body.currency,
          currentBidMicros: currentCpaMicros,
          proposedBidMicros: proposedCpaMicros,
          targetRoas: body.targetRoas,
        });
        if (!evalRes.passed) {
          return {
            passed: false,
            reason: evalRes.blockingReason ?? 'Bidding change blocked by guardrail.',
            details: evalRes.blockingDetails,
            blockedAfter: {
              biddingStrategy: body.strategy,
              targetCpaMicros: body.targetCpaMicros ?? null,
              targetRoas: body.targetRoas ?? null,
            },
          };
        }
        return { passed: true };
      },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
        await adapter.updateCampaignBidding(
          {
            platform: campaign.platform,
            accountExternalId: campaign.account.externalId,
            entityType: 'CAMPAIGN',
            externalId: campaign.externalId,
          },
          {
            strategy: body.strategy,
            targetCpaMicros: proposedCpaMicros,
            targetRoas: body.targetRoas,
          },
        );

        const updated = await this.repo.updateCampaignBidding(
          campaign.id,
          body.strategy,
          nextPlatformConfig as Prisma.InputJsonValue,
        );

        return {
          id: updated.id,
          biddingStrategy: updated.biddingStrategy,
          platformConfig: updated.platformConfig,
          currency: campaign.account.currency,
        };
      },
      after: (updated) => ({
        biddingStrategy: updated.biddingStrategy,
        bidding: nextPlatformConfig['bidding'],
      }),
    });
  }
}
