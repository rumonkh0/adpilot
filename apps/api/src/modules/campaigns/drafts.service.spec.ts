import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { AuditService } from '../audit/audit.service';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository } from './campaigns.repository';
import { DraftsService } from './drafts.service';

describe('failed draft validation', () => {
  it('returns the persisted draft version in the audited platform validation error', async () => {
    const record = jest.fn().mockResolvedValue(undefined);
    const repo = {
      findDraftById: jest.fn().mockResolvedValue({
        id: 'draft-id',
        status: 'DRAFT',
        version: 1,
        platform: 'GOOGLE',
        kind: 'CAMPAIGN',
        payload: {},
        account: { currency: 'USD', externalId: '123', connection: { mode: 'SANDBOX' } },
      }),
      updateDraftWithVersion: jest.fn().mockResolvedValue({ version: 2 }),
    };
    const errors = [{ code: 'REQUIRED', path: 'name', message: 'Campaign name is required.' }];
    const resolver = {
      forConnection: () => ({
        validateDraft: async () => ({ valid: false, errors, warnings: [] }),
      }),
    };
    const service = new DraftsService(
      repo as unknown as CampaignsRepository,
      resolver as unknown as ConnectionAdapterResolver,
      {} as GuardrailsService,
      new GuardedWriteExecutor({ record } as unknown as AuditService),
    );
    await expect(
      service.validateDraft('draft-id', { requestId: 'r1', actor: 'tester' }),
    ).rejects.toMatchObject({
      httpStatus: 422,
      details: { version: 2, errors },
    });
    expect(repo.updateDraftWithVersion).toHaveBeenCalledWith(
      'draft-id',
      1,
      expect.objectContaining({ status: 'DRAFT' }),
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'r1', outcome: 'FAILED' }),
    );
  });
});
