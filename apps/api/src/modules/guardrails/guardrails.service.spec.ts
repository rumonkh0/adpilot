import { GuardrailPolicy } from '@prisma/client';
import { validateEnvConfig } from '../../common/config/env.config';
import { GuardrailBlockedError } from '../../common/errors/adpilot.error';
import { AuditService } from '../audit/audit.service';
import { GuardrailsRepository } from './guardrails.repository';
import { GuardrailsService } from './guardrails.service';

function makePolicy(overrides: Partial<GuardrailPolicy>): GuardrailPolicy {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    scope: 'GLOBAL',
    platform: null,
    accountId: null,
    currency: 'USD',
    maxDailyBudgetMicros: 50_000_000n,
    maxLifetimeBudgetMicros: null,
    maxChangePct: 20,
    requireApproval: true,
    requireActivateConfirm: true,
    enabled: true,
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('GuardrailsService (boundary & scope precedence unit tests)', () => {
  const mockAudit = {
    record: jest.fn(),
    list: jest.fn(),
  } as unknown as AuditService;

  const createService = (policies: GuardrailPolicy[], envOverrides: Record<string, string> = {}) => {
    const repo = {
      findCandidates: jest.fn().mockResolvedValue(policies),
      findById: jest.fn().mockResolvedValue(policies[0] ?? null),
      listAll: jest.fn().mockResolvedValue(policies),
      create: jest.fn(),
      update: jest.fn(),
    } as unknown as GuardrailsRepository;
    const env = validateEnvConfig(envOverrides);
    return new GuardrailsService(repo, mockAudit, env);
  };

  it('resolves scope strictly by specificity: ACCOUNT > PLATFORM > GLOBAL', async () => {
    const accId = '11111111-1111-1111-1111-111111111111';
    const service = createService([
      makePolicy({ scope: 'GLOBAL', maxDailyBudgetMicros: 50_000_000n }),
      makePolicy({ scope: 'PLATFORM', platform: 'GOOGLE', maxDailyBudgetMicros: 80_000_000n }),
      makePolicy({ scope: 'ACCOUNT', accountId: accId, maxDailyBudgetMicros: 120_000_000n }),
    ]);

    const resolved = await service.resolvePolicy(accId, 'GOOGLE');
    expect(resolved.scope).toBe('ACCOUNT');
    expect(resolved.maxDailyBudgetMicros).toBe(120_000_000n);

    const platformService = createService([
      makePolicy({ scope: 'GLOBAL', maxDailyBudgetMicros: 50_000_000n }),
      makePolicy({ scope: 'PLATFORM', platform: 'GOOGLE', maxDailyBudgetMicros: 80_000_000n }),
    ]);
    const resolvedPlat = await platformService.resolvePolicy(accId, 'GOOGLE');
    expect(resolvedPlat.scope).toBe('PLATFORM');
    expect(resolvedPlat.maxDailyBudgetMicros).toBe(80_000_000n);
  });

  it('enforces exact maxDailyBudgetMicros boundary (equal passes, +1 micro blocks)', async () => {
    const service = createService([makePolicy({ maxDailyBudgetMicros: 50_000_000n })]);

    const exact = await service.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'GOOGLE',
      proposedBudgetMicros: 50_000_000n,
      proposedCurrency: 'USD',
    });
    expect(exact.passed).toBe(true);

    const overByOneMicro = await service.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'GOOGLE',
      proposedBudgetMicros: 50_000_001n,
      proposedCurrency: 'USD',
    });
    expect(overByOneMicro.passed).toBe(false);
    expect(overByOneMicro.blockingDetails?.['rule']).toBe('maxDailyBudget');

    const lifetimeService = createService([
      makePolicy({ maxDailyBudgetMicros: 50_000_000n, maxLifetimeBudgetMicros: 500_000_000n }),
    ]);
    const lifetimeOk = await lifetimeService.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'META',
      proposedBudgetMicros: 500_000_000n,
      proposedCurrency: 'USD',
      budgetKind: 'LIFETIME',
    });
    expect(lifetimeOk.passed).toBe(true);

    const lifetimeOver = await lifetimeService.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'META',
      proposedBudgetMicros: 500_000_001n,
      proposedCurrency: 'USD',
      budgetKind: 'LIFETIME',
    });
    expect(lifetimeOver.passed).toBe(false);
    expect(lifetimeOver.blockingDetails?.['rule']).toBe('maxLifetimeBudget');
  });

  it('enforces exact maxChangePct boundary using BigInt math (+20% passes, +20.0001% blocks, -25% blocks)', async () => {
    const service = createService([
      makePolicy({ maxDailyBudgetMicros: 100_000_000n, maxChangePct: 20 }),
    ]);

    // 20_000_000 -> 24_000_000 is exact +20%
    const exactPlus20 = await service.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'META',
      currentBudgetMicros: 20_000_000n,
      proposedBudgetMicros: 24_000_000n,
      proposedCurrency: 'USD',
    });
    expect(exactPlus20.passed).toBe(true);

    // 20_000_000 -> 24_000_001 is strictly > +20%
    const overPlus20 = await service.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'META',
      currentBudgetMicros: 20_000_000n,
      proposedBudgetMicros: 24_000_001n,
      proposedCurrency: 'USD',
    });
    expect(overPlus20.passed).toBe(false);
    expect(overPlus20.blockingDetails?.['rule']).toBe('maxChangePct');

    // 20_000_000 -> 15_000_000 is -25% (exceeds ±20%)
    const minus25 = await service.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'META',
      currentBudgetMicros: 20_000_000n,
      proposedBudgetMicros: 15_000_000n,
      proposedCurrency: 'USD',
    });
    expect(minus25.passed).toBe(false);
    expect(minus25.blockingDetails?.['rule']).toBe('maxChangePct');
  });

  it('blocks currency mismatch and missing activation confirmation', async () => {
    const service = createService([makePolicy({ requireActivateConfirm: true })]);

    const currencyMismatch = await service.evaluateBudget({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'GOOGLE',
      proposedBudgetMicros: 10_000_000n,
      proposedCurrency: 'BDT',
    });
    expect(currencyMismatch.passed).toBe(false);
    expect(currencyMismatch.blockingDetails?.['rule']).toBe('currencyMatch');

    const unconfirmed = await service.evaluateActivation({
      accountId: 'acc-1',
      platform: 'GOOGLE',
      confirm: false,
    });
    expect(unconfirmed.passed).toBe(false);

    const confirmed = await service.evaluateActivation({
      accountId: 'acc-1',
      platform: 'GOOGLE',
      confirm: true,
    });
    expect(confirmed.passed).toBe(true);
  });

  it('forbids disabling a guardrail policy in MODE=live', async () => {
    const liveService = createService([makePolicy({})], {
      MODE: 'live',
      ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      JWT_SECRET: 'live-jwt-signing-secret-at-least-32-chars',
      META_APP_ID: 'a',
      META_APP_SECRET: 's',
      META_SYSTEM_USER_TOKEN: 't',
      META_AD_ACCOUNT_ID: 'act_1',
    });

    await expect(
      liveService.update(
        '00000000-0000-0000-0000-000000000001',
        {
          currency: 'USD',
          maxDailyBudgetMicros: '50000000',
          maxChangePct: 20,
          requireApproval: true,
          requireActivateConfirm: true,
          enabled: false,
        },
        { requestId: 'req-1', actor: 'admin' },
      ),
    ).rejects.toThrow(GuardrailBlockedError);
  });

  it('enforces evaluateBidChange currency match, maxBidCap, and maxBidChangePct boundaries', async () => {
    const service = createService([
      makePolicy({ maxDailyBudgetMicros: 50_000_000n, maxChangePct: 20 }),
    ]);

    const okBid = await service.evaluateBidChange({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'GOOGLE',
      proposedCurrency: 'USD',
      currentBidMicros: 1_000_000n,
      proposedBidMicros: 1_200_000n, // +20%
    });
    expect(okBid.passed).toBe(true);

    const jumpBlocked = await service.evaluateBidChange({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'GOOGLE',
      proposedCurrency: 'USD',
      currentBidMicros: 1_000_000n,
      proposedBidMicros: 1_200_001n,
    });
    expect(jumpBlocked.passed).toBe(false);
    expect(jumpBlocked.blockingDetails?.['rule']).toBe('maxBidChangePct');

    const capBlocked = await service.evaluateBidChange({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'META',
      proposedCurrency: 'USD',
      proposedBidMicros: 50_000_001n,
    });
    expect(capBlocked.passed).toBe(false);
    expect(capBlocked.blockingDetails?.['rule']).toBe('maxBidCap');

    const currencyBlocked = await service.evaluateBidChange({
      accountId: 'acc-1',
      accountCurrency: 'USD',
      platform: 'GOOGLE',
      proposedCurrency: 'BDT',
      proposedBidMicros: 1_000_000n,
    });
    expect(currencyBlocked.passed).toBe(false);
    expect(currencyBlocked.blockingDetails?.['rule']).toBe('currencyMatch');
  });
});
