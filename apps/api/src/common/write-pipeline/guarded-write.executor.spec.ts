import { AuditService } from '../../modules/audit/audit.service';
import { GuardrailBlockedError } from '../errors/adpilot.error';
import { RequestContext } from '../request-id/request-context.decorator';
import { GuardedWriteExecutor } from './guarded-write.executor';

describe('GuardedWriteExecutor', () => {
  const ctx: RequestContext = {
    requestId: 'req-123',
    actor: 'tester',
    actorUserId: 'user-1',
  };

  let recordMock: jest.Mock;
  let executor: GuardedWriteExecutor;

  beforeEach(() => {
    recordMock = jest.fn().mockResolvedValue({});
    executor = new GuardedWriteExecutor({ record: recordMock } as unknown as AuditService);
  });

  it('executes unguarded and guarded-passing writes, resolves entity overrides, and records SUCCESS audit', async () => {
    const res = await executor.run({
      action: 'budget.update',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: 'cmp-1',
        platform: 'GOOGLE',
        mode: 'DEMO',
      },
      ctx,
      reason: 'controlled scale',
      before: { dailyBudgetMicros: 25_000_000n },
      guard: async () => ({ passed: true }),
      execute: async () => ({ id: 'cmp-1', dailyBudgetMicros: 28_000_000n }),
      resolveSuccessEntity: (r) => ({ entityId: r.id }),
      after: (r) => ({ dailyBudgetMicros: r.dailyBudgetMicros }),
    });

    expect(res).toEqual({ id: 'cmp-1', dailyBudgetMicros: 28_000_000n });
    expect(recordMock).toHaveBeenCalledTimes(1);
    expect(recordMock).toHaveBeenCalledWith({
      requestId: 'req-123',
      actor: 'tester',
      actorUserId: 'user-1',
      action: 'budget.update',
      entityType: 'CAMPAIGN',
      entityId: 'cmp-1',
      platform: 'GOOGLE',
      mode: 'DEMO',
      outcome: 'SUCCESS',
      reason: 'controlled scale',
      before: { dailyBudgetMicros: 25_000_000n },
      after: { dailyBudgetMicros: 28_000_000n },
      draftId: null,
    });
  });

  it('skips execute, invokes onBlocked, records BLOCKED audit, and throws GuardrailBlockedError when guard fails', async () => {
    const executeMock = jest.fn();
    const onBlockedMock = jest.fn().mockResolvedValue(undefined);

    let caught: unknown;
    try {
      await executor.run({
        action: 'budget.update',
        entity: {
          entityType: 'CAMPAIGN',
          entityId: 'cmp-1',
          platform: 'META',
          mode: 'DEMO',
          draftId: 'draft-9',
        },
        ctx,
        before: { dailyBudgetMicros: 25_000_000n },
        guard: async () => ({
          passed: false,
          reason: 'Exceeds max cap',
          details: { rule: 'maxDailyBudget' },
          blockedBefore: { status: 'VALIDATED' },
          blockedAfter: { dailyBudgetMicros: 90_000_000n },
        }),
        onBlocked: onBlockedMock,
        execute: executeMock,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GuardrailBlockedError);
    expect((caught as GuardrailBlockedError).details).toEqual({ rule: 'maxDailyBudget' });
    expect(executeMock).not.toHaveBeenCalled();
    expect(onBlockedMock).toHaveBeenCalledTimes(1);
    expect(recordMock).toHaveBeenCalledWith({
      requestId: 'req-123',
      actor: 'tester',
      actorUserId: 'user-1',
      action: 'budget.update',
      entityType: 'CAMPAIGN',
      entityId: 'cmp-1',
      platform: 'META',
      mode: 'DEMO',
      outcome: 'BLOCKED',
      reason: 'Exceeds max cap',
      before: { status: 'VALIDATED' },
      after: { dailyBudgetMicros: 90_000_000n },
      draftId: 'draft-9',
    });
  });

  it('invokes onFailure, records FAILED audit, and rethrows the original error when execute throws', async () => {
    const originalError = new Error('Platform rejected bidding update');
    const onFailureMock = jest.fn().mockResolvedValue(undefined);

    await expect(
      executor.run({
        action: 'bidding.update',
        entity: {
          entityType: 'CAMPAIGN',
          entityId: 'cmp-2',
          platform: 'GOOGLE',
          mode: 'SANDBOX',
        },
        ctx,
        before: { biddingStrategy: 'MANUAL_CPC' },
        execute: async () => {
          throw originalError;
        },
        onFailure: onFailureMock,
        failedReason: (err) => `custom: ${(err as Error).message}`,
        failedAfter: () => ({ failed: true }),
      }),
    ).rejects.toBe(originalError);

    expect(onFailureMock).toHaveBeenCalledWith(originalError);
    expect(recordMock).toHaveBeenCalledWith({
      requestId: 'req-123',
      actor: 'tester',
      actorUserId: 'user-1',
      action: 'bidding.update',
      entityType: 'CAMPAIGN',
      entityId: 'cmp-2',
      platform: 'GOOGLE',
      mode: 'SANDBOX',
      outcome: 'FAILED',
      reason: 'custom: Platform rejected bidding update',
      before: { biddingStrategy: 'MANUAL_CPC' },
      after: { failed: true },
      draftId: null,
    });
  });

  it('still rethrows the original error if onFailure and audit recording fail on the FAILED path', async () => {
    const originalError = new Error('Original adapter error');
    const onFailureMock = jest.fn().mockRejectedValue(new Error('onFailure DB error'));
    recordMock.mockRejectedValue(new Error('audit DB error'));

    await expect(
      executor.run({
        action: 'status.update',
        entity: {
          entityType: 'AD',
          entityId: 'ad-1',
          platform: 'META',
          mode: 'LIVE',
        },
        ctx,
        execute: async () => {
          throw originalError;
        },
        onFailure: onFailureMock,
      }),
    ).rejects.toBe(originalError);
  });
});
