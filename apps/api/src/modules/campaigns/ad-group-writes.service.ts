import {
  createMoney,
  DbMode,
  parseMicros,
  UpdateAdGroupBudgetRequest,
  UpdateAdGroupTargetingRequest,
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
export class AdGroupWritesService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly guardrailsService: GuardrailsService,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async getAdGroup(id: string) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);
    return {
      id: ag.id,
      campaignId: ag.campaignId,
      platform: ag.platform,
      externalId: ag.externalId,
      name: ag.name,
      status: ag.status,
      currency: ag.campaign.account.currency,
      dailyBudgetMicros: ag.dailyBudgetMicros?.toString() ?? null,
      lifetimeBudgetMicros: ag.lifetimeBudgetMicros?.toString() ?? null,
      bidAmountMicros: ag.bidAmountMicros?.toString() ?? null,
      adSchedule: ag.adSchedule,
      platformConfig: ag.platformConfig,
      learningStatus: ag.learningStatus,
      targeting: ag.targeting,
      ads: ag.ads.map((a) => ({ id: a.id, name: a.name, status: a.status })),
      keywords: ag.keywords.map((k) => ({
        id: k.id,
        text: k.text,
        matchType: k.matchType,
        status: k.status,
        qualityScore: k.qualityScore,
      })),
    };
  }

  async updateAdGroupStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'status.update',
      entity: {
        entityType: 'AD_GROUP',
        entityId: ag.id,
        platform: ag.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { status: ag.status },
      guard: async () => {
        if (body.status !== 'ACTIVE') return { passed: true };
        const check = await this.guardrailsService.evaluateActivation({
          accountId: ag.campaign.accountId,
          platform: ag.platform,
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
        const adapter = this.adapterResolver.forConnection(ag.campaign.account.connection);
        await adapter.setStatus(
          {
            platform: ag.platform,
            accountExternalId: ag.campaign.account.externalId,
            entityType: 'AD_GROUP',
            externalId: ag.externalId,
          },
          body.status,
        );

        const updated = await this.repo.updateAdGroupStatus(ag.id, body.status);
        return { id: updated.id, status: updated.status };
      },
      after: (updated) => ({ status: updated.status }),
    });
  }

  async updateAdGroupBudget(id: string, body: UpdateAdGroupBudgetRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    const proposedDaily = body.dailyBudgetMicros ? parseMicros(body.dailyBudgetMicros) : undefined;
    const proposedLifetime = body.lifetimeBudgetMicros
      ? parseMicros(body.lifetimeBudgetMicros)
      : undefined;
    const proposedBid = body.bidAmountMicros ? parseMicros(body.bidAmountMicros) : undefined;

    const hasBudgetChange = proposedDaily !== undefined || proposedLifetime !== undefined;
    const budgetKind: 'DAILY' | 'LIFETIME' =
      proposedLifetime !== undefined ? 'LIFETIME' : 'DAILY';
    const proposedBudgetVal = proposedLifetime ?? proposedDaily;

    return this.writeExecutor.run({
      action: 'budget.update',
      entity: {
        entityType: 'AD_GROUP',
        entityId: ag.id,
        platform: ag.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: {
        dailyBudgetMicros: ag.dailyBudgetMicros,
        lifetimeBudgetMicros: ag.lifetimeBudgetMicros,
        bidAmountMicros: ag.bidAmountMicros,
      },
      guard: async () => {
        if (hasBudgetChange && proposedBudgetVal !== undefined) {
          const currentVal =
            budgetKind === 'LIFETIME' ? ag.lifetimeBudgetMicros : ag.dailyBudgetMicros;
          const evalRes = await this.guardrailsService.evaluateBudget({
            accountId: ag.campaign.accountId,
            accountCurrency: ag.campaign.account.currency,
            platform: ag.platform,
            currentBudgetMicros: currentVal,
            proposedBudgetMicros: proposedBudgetVal,
            proposedCurrency: body.currency,
            budgetKind,
          });
          if (!evalRes.passed) {
            return {
              passed: false,
              reason: evalRes.blockingReason ?? 'Ad group budget blocked by guardrail.',
              details: evalRes.blockingDetails,
              blockedBefore: {
                dailyBudgetMicros: ag.dailyBudgetMicros,
                lifetimeBudgetMicros: ag.lifetimeBudgetMicros,
              },
              blockedAfter: {
                dailyBudgetMicros: proposedDaily,
                lifetimeBudgetMicros: proposedLifetime,
              },
            };
          }
        }

        if (proposedBid !== undefined) {
          const bidEval = await this.guardrailsService.evaluateBidChange({
            accountId: ag.campaign.accountId,
            accountCurrency: ag.campaign.account.currency,
            platform: ag.platform,
            proposedCurrency: body.currency,
            currentBidMicros: ag.bidAmountMicros,
            proposedBidMicros: proposedBid,
          });
          if (!bidEval.passed) {
            return {
              passed: false,
              reason: bidEval.blockingReason ?? 'Ad group bid blocked by guardrail.',
              details: bidEval.blockingDetails,
              blockedBefore: { bidAmountMicros: ag.bidAmountMicros },
              blockedAfter: { bidAmountMicros: proposedBid },
            };
          }
        }

        return { passed: true };
      },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(ag.campaign.account.connection);
        const agRef = {
          platform: ag.platform,
          accountExternalId: ag.campaign.account.externalId,
          entityType: 'AD_GROUP' as const,
          externalId: ag.externalId,
        };

        if (hasBudgetChange && proposedBudgetVal !== undefined) {
          await adapter.updateBudget(
            agRef,
            createMoney(proposedBudgetVal, body.currency),
            budgetKind,
          );
        }

        if (proposedBid !== undefined) {
          await adapter.updateAdGroupBid(
            agRef,
            createMoney(proposedBid, body.currency),
            body.bidStrategy,
          );
        }

        const updated = await this.repo.updateAdGroupBudget(ag.id, {
          ...(proposedDaily !== undefined ? { dailyBudgetMicros: proposedDaily } : {}),
          ...(proposedLifetime !== undefined ? { lifetimeBudgetMicros: proposedLifetime } : {}),
          ...(proposedBid !== undefined ? { bidAmountMicros: proposedBid } : {}),
        });

        return {
          id: updated.id,
          dailyBudgetMicros: updated.dailyBudgetMicros?.toString() ?? null,
          lifetimeBudgetMicros: updated.lifetimeBudgetMicros?.toString() ?? null,
          bidAmountMicros: updated.bidAmountMicros?.toString() ?? null,
          currency: ag.campaign.account.currency,
        };
      },
      after: (updated) => ({
        dailyBudgetMicros: updated.dailyBudgetMicros,
        lifetimeBudgetMicros: updated.lifetimeBudgetMicros,
        bidAmountMicros: updated.bidAmountMicros,
      }),
    });
  }

  async updateAdGroupSchedule(id: string, body: UpdateScheduleRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'schedule.update',
      entity: {
        entityType: 'AD_GROUP',
        entityId: ag.id,
        platform: ag.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { adSchedule: ag.adSchedule },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(ag.campaign.account.connection);
        await adapter.updateSchedule(
          {
            platform: ag.platform,
            accountExternalId: ag.campaign.account.externalId,
            entityType: 'AD_GROUP',
            externalId: ag.externalId,
          },
          body.schedule,
        );

        const updated = await this.repo.updateAdGroupSchedule(
          ag.id,
          body.schedule as unknown as Prisma.InputJsonValue,
        );

        return { id: updated.id, adSchedule: updated.adSchedule };
      },
      after: (updated) => ({ adSchedule: updated.adSchedule }),
    });
  }

  async updateAdGroupTargeting(
    id: string,
    body: UpdateAdGroupTargetingRequest,
    ctx: RequestContext,
  ) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'targeting.update',
      entity: {
        entityType: 'AD_GROUP',
        entityId: ag.id,
        platform: ag.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { targeting: ag.targeting },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(ag.campaign.account.connection);
        await adapter.updateTargeting(
          {
            platform: ag.platform,
            accountExternalId: ag.campaign.account.externalId,
            entityType: 'AD_GROUP',
            externalId: ag.externalId,
            parentExternalId: ag.campaign.externalId,
          },
          body.targeting,
        );

        const updated = await this.repo.updateAdGroupTargeting(
          ag.id,
          body.targeting as Prisma.InputJsonValue,
        );

        return { id: updated.id, targeting: updated.targeting };
      },
      after: (updated) => ({ targeting: updated.targeting }),
    });
  }
}
