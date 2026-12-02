import { CreateCreativeRequest, CreativesListQuery, DbMode } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { CampaignsRepository } from './campaigns.repository';

@Injectable()
export class CreativesService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async listCreatives(query: CreativesListQuery) {
    const { items, nextCursor } = await this.repo.listCreatives(query);
    return { data: items, nextCursor };
  }

  async createCreative(body: CreateCreativeRequest, ctx: RequestContext) {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);

    return this.writeExecutor.run({
      action: 'creative.create',
      entity: {
        entityType: 'CREATIVE',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () => this.repo.createCreative(account.platform, body),
      resolveSuccessEntity: (created) => ({ entityId: created.id }),
      after: (created) => ({ id: created.id, name: created.name, type: created.type }),
    });
  }
}
