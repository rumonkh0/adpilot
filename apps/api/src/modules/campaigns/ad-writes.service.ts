import { DbMode, UpdateEntityStatusRequest } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository } from './campaigns.repository';

@Injectable()
export class AdWritesService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly guardrailsService: GuardrailsService,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async getAd(id: string) {
    const ad = await this.repo.findAdById(id);
    if (!ad) throw new NotFoundError(`Ad ${id} was not found.`);
    return {
      id: ad.id,
      adGroupId: ad.adGroupId,
      creativeId: ad.creativeId,
      platform: ad.platform,
      externalId: ad.externalId,
      name: ad.name,
      status: ad.status,
      qualityRanking: ad.qualityRanking,
      engagementRanking: ad.engagementRanking,
      conversionRanking: ad.conversionRanking,
      disapprovalReason: ad.disapprovalReason,
      creative: ad.creative,
    };
  }

  async updateAdStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const ad = await this.repo.findAdById(id);
    if (!ad) throw new NotFoundError(`Ad ${id} was not found.`);

    const mode = ad.adGroup.campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'status.update',
      entity: {
        entityType: 'AD',
        entityId: ad.id,
        platform: ad.platform,
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { status: ad.status },
      guard: async () => {
        if (body.status !== 'ACTIVE') return { passed: true };
        const check = await this.guardrailsService.evaluateActivation({
          accountId: ad.adGroup.campaign.accountId,
          platform: ad.platform,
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
        const adapter = this.adapterResolver.forConnection(ad.adGroup.campaign.account.connection);
        await adapter.setStatus(
          {
            platform: ad.platform,
            accountExternalId: ad.adGroup.campaign.account.externalId,
            entityType: 'AD',
            externalId: ad.externalId,
            parentExternalId: ad.adGroup.externalId,
          },
          body.status,
        );

        const updated = await this.repo.updateAdStatus(ad.id, body.status);
        return { id: updated.id, status: updated.status };
      },
      after: (updated) => ({ status: updated.status }),
    });
  }
}
