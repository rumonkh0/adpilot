import {
  BudgetPlanItem,
  BudgetsListResponse,
  CreateGuardrailPolicyRequest,
  DbMode,
  ExchangeRateItem,
  ExchangeRatesListResponse,
  formatMoney,
  GuardrailCheckItem,
  GuardrailPolicyItem,
  GuardrailsListResponse,
  parseMicros,
  Platform,
  UpdateGuardrailPolicyRequest,
  UpsertBudgetPlanRequest,
  UpsertExchangeRateRequest,
} from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { BudgetPlan, ExchangeRate, GuardrailPolicy } from '@prisma/client';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import {
  GuardrailBlockedError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { AuditService } from '../audit/audit.service';
import { GuardrailsRepository } from './guardrails.repository';

export interface ResolvedGuardrailPolicy {
  readonly scope: 'ACCOUNT' | 'PLATFORM' | 'GLOBAL';
  readonly currency: string;
  readonly maxDailyBudgetMicros: bigint;
  readonly maxLifetimeBudgetMicros: bigint;
  readonly maxChangePct: number;
  readonly requireApproval: boolean;
  readonly requireActivateConfirm: boolean;
  readonly enabled: boolean;
}

export interface BudgetGuardrailEvaluation {
  readonly passed: boolean;
  readonly policy: ResolvedGuardrailPolicy;
  readonly checks: GuardrailCheckItem[];
  readonly blockingReason?: string;
  readonly blockingDetails?: Record<string, unknown>;
}

function mapPolicy(p: GuardrailPolicy): GuardrailPolicyItem {
  return {
    id: p.id,
    scope: p.scope,
    platform: p.platform,
    accountId: p.accountId,
    currency: p.currency,
    maxDailyBudgetMicros: p.maxDailyBudgetMicros.toString(),
    maxLifetimeBudgetMicros: p.maxLifetimeBudgetMicros
      ? p.maxLifetimeBudgetMicros.toString()
      : null,
    maxChangePct: p.maxChangePct,
    requireApproval: p.requireApproval,
    requireActivateConfirm: p.requireActivateConfirm,
    enabled: p.enabled,
    updatedAt: p.updatedAt.toISOString(),
  };
}

@Injectable()
export class GuardrailsService {
  constructor(
    private readonly repo: GuardrailsRepository,
    private readonly auditService: AuditService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  async list(): Promise<GuardrailsListResponse> {
    const policies = await this.repo.listAll();
    return { data: policies.map(mapPolicy) };
  }

  async create(
    body: CreateGuardrailPolicyRequest,
    ctx: RequestContext,
  ): Promise<GuardrailPolicyItem> {
    if (body.scope === 'GLOBAL' && (body.platform || body.accountId)) {
      throw new ValidationError('GLOBAL guardrail policy must not specify platform or accountId.');
    }
    if (body.scope === 'PLATFORM' && (!body.platform || body.accountId)) {
      throw new ValidationError('PLATFORM guardrail policy requires platform and no accountId.');
    }
    if (body.scope === 'ACCOUNT' && !body.accountId) {
      throw new ValidationError('ACCOUNT guardrail policy requires accountId.');
    }
    if (!body.enabled && this.envConfig.MODE === 'live') {
      throw new GuardrailBlockedError('Disabling guardrail policies is forbidden in LIVE mode.', {
        rule: 'liveGuardrailProtection',
      });
    }

    const created = await this.repo.create(body);
    const mapped = mapPolicy(created);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'guardrail.create',
      entityType: 'GUARDRAIL_POLICY',
      entityId: created.id,
      platform: created.platform,
      mode: this.envConfig.MODE.toUpperCase() as DbMode,
      outcome: 'SUCCESS',
      after: mapped,
    });

    return mapped;
  }

  async update(
    id: string,
    body: UpdateGuardrailPolicyRequest,
    ctx: RequestContext,
  ): Promise<GuardrailPolicyItem> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError(`Guardrail policy ${id} was not found.`);
    }
    if (!body.enabled && this.envConfig.MODE === 'live') {
      throw new GuardrailBlockedError('Disabling guardrail policies is forbidden in LIVE mode.', {
        rule: 'liveGuardrailProtection',
      });
    }

    const before = mapPolicy(existing);
    const updated = await this.repo.update(id, body);
    const after = mapPolicy(updated);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'guardrail.update',
      entityType: 'GUARDRAIL_POLICY',
      entityId: updated.id,
      platform: updated.platform,
      mode: this.envConfig.MODE.toUpperCase() as DbMode,
      outcome: 'SUCCESS',
      before,
      after,
    });

    return after;
  }

  /**
   * Resolves the applicable guardrail policy strictly in specificity order:
   * ACCOUNT > PLATFORM > GLOBAL (falling back to env defaults).
   */
  async resolvePolicy(accountId: string, platform: Platform): Promise<ResolvedGuardrailPolicy> {
    const candidates = await this.repo.findCandidates(accountId, platform);

    const accountPolicy = candidates.find((p) => p.scope === 'ACCOUNT' && p.accountId === accountId);
    if (accountPolicy) {
      return {
        scope: 'ACCOUNT',
        currency: accountPolicy.currency,
        maxDailyBudgetMicros: accountPolicy.maxDailyBudgetMicros,
        maxLifetimeBudgetMicros:
          accountPolicy.maxLifetimeBudgetMicros ?? accountPolicy.maxDailyBudgetMicros * 30n,
        maxChangePct: accountPolicy.maxChangePct,
        requireApproval: accountPolicy.requireApproval,
        requireActivateConfirm: accountPolicy.requireActivateConfirm,
        enabled: accountPolicy.enabled,
      };
    }

    const platformPolicy = candidates.find(
      (p) => p.scope === 'PLATFORM' && p.platform === platform && p.accountId === null,
    );
    if (platformPolicy) {
      return {
        scope: 'PLATFORM',
        currency: platformPolicy.currency,
        maxDailyBudgetMicros: platformPolicy.maxDailyBudgetMicros,
        maxLifetimeBudgetMicros:
          platformPolicy.maxLifetimeBudgetMicros ?? platformPolicy.maxDailyBudgetMicros * 30n,
        maxChangePct: platformPolicy.maxChangePct,
        requireApproval: platformPolicy.requireApproval,
        requireActivateConfirm: platformPolicy.requireActivateConfirm,
        enabled: platformPolicy.enabled,
      };
    }

    const globalPolicy = candidates.find(
      (p) => p.scope === 'GLOBAL' && p.platform === null && p.accountId === null,
    );
    if (globalPolicy) {
      return {
        scope: 'GLOBAL',
        currency: globalPolicy.currency,
        maxDailyBudgetMicros: globalPolicy.maxDailyBudgetMicros,
        maxLifetimeBudgetMicros:
          globalPolicy.maxLifetimeBudgetMicros ?? globalPolicy.maxDailyBudgetMicros * 30n,
        maxChangePct: globalPolicy.maxChangePct,
        requireApproval: globalPolicy.requireApproval,
        requireActivateConfirm: globalPolicy.requireActivateConfirm,
        enabled: globalPolicy.enabled,
      };
    }

    const fallbackDaily = parseMicros(this.envConfig.GUARDRAIL_MAX_DAILY_BUDGET_MICROS);
    return {
      scope: 'GLOBAL',
      currency: 'USD',
      maxDailyBudgetMicros: fallbackDaily,
      maxLifetimeBudgetMicros: fallbackDaily * 30n,
      maxChangePct: this.envConfig.GUARDRAIL_MAX_CHANGE_PCT,
      requireApproval: true,
      requireActivateConfirm: true,
      enabled: true,
    };
  }

  async evaluateBudget(params: {
    accountId: string;
    accountCurrency: string;
    platform: Platform;
    proposedBudgetMicros: bigint;
    proposedCurrency: string;
    currentBudgetMicros?: bigint | null;
    budgetKind?: 'DAILY' | 'LIFETIME';
  }): Promise<BudgetGuardrailEvaluation> {
    const policy = await this.resolvePolicy(params.accountId, params.platform);
    const checks: GuardrailCheckItem[] = [];
    const budgetKind = params.budgetKind ?? 'DAILY';

    // 1. Currency match (always enforced, even if policy disabled)
    const currencyMatchesAccount = params.proposedCurrency === params.accountCurrency;
    checks.push({
      rule: 'currencyMatch',
      passed: currencyMatchesAccount,
      ...(currencyMatchesAccount
        ? {}
        : {
            message: `Currency ${params.proposedCurrency} does not match account currency ${params.accountCurrency}.`,
          }),
    });

    if (!currencyMatchesAccount) {
      return {
        passed: false,
        policy,
        checks,
        blockingReason: `Currency mismatch: ${params.proposedCurrency} != ${params.accountCurrency}`,
        blockingDetails: {
          rule: 'currencyMatch',
          expectedCurrency: params.accountCurrency,
          actualCurrency: params.proposedCurrency,
        },
      };
    }

    if (!policy.enabled) {
      checks.push({
        rule: 'policyDisabled',
        passed: true,
        note: 'Guardrail policy is disabled for this scope.',
      });
      return { passed: true, policy, checks };
    }

    // 2. Positive budget & max daily/lifetime budget cap
    const capMicros =
      budgetKind === 'LIFETIME' ? policy.maxLifetimeBudgetMicros : policy.maxDailyBudgetMicros;
    const capRuleName = budgetKind === 'LIFETIME' ? 'maxLifetimeBudget' : 'maxDailyBudget';
    const kindLabel = budgetKind === 'LIFETIME' ? 'Lifetime' : 'Daily';

    const withinBudgetCap =
      params.proposedBudgetMicros > 0n && params.proposedBudgetMicros <= capMicros;
    checks.push({
      rule: capRuleName,
      passed: withinBudgetCap,
      limitMicros: capMicros.toString(),
      actualMicros: params.proposedBudgetMicros.toString(),
      ...(withinBudgetCap
        ? {}
        : {
            message: `${kindLabel} budget ${formatMoney(params.proposedBudgetMicros, params.accountCurrency)} exceeds the maximum ${formatMoney(capMicros, params.accountCurrency)} for this account.`,
          }),
    });

    if (!withinBudgetCap) {
      return {
        passed: false,
        policy,
        checks,
        blockingReason: `${kindLabel} budget ${formatMoney(params.proposedBudgetMicros, params.accountCurrency)} exceeds the maximum ${formatMoney(capMicros, params.accountCurrency)} for this account.`,
        blockingDetails: {
          rule: capRuleName,
          limitMicros: capMicros.toString(),
          actualMicros: params.proposedBudgetMicros.toString(),
        },
      };
    }

    // 3. Max change percentage (pure BigInt integer boundary math!)
    if (params.currentBudgetMicros !== undefined && params.currentBudgetMicros !== null && params.currentBudgetMicros > 0n) {
      const diff = params.proposedBudgetMicros - params.currentBudgetMicros;
      const absDiff = diff < 0n ? -diff : diff;
      const maxAllowedDiffX100 = params.currentBudgetMicros * BigInt(policy.maxChangePct);
      const actualDiffX100 = absDiff * 100n;
      const actualPctSigned =
        Math.round(Number((diff * 10_000n) / params.currentBudgetMicros)) / 100;

      const withinChangePct = actualDiffX100 <= maxAllowedDiffX100;
      checks.push({
        rule: 'maxChangePct',
        passed: withinChangePct,
        limitPct: policy.maxChangePct,
        actualPct: actualPctSigned,
        ...(withinChangePct
          ? {}
          : {
              message: `Budget change of ${actualPctSigned >= 0 ? '+' : ''}${actualPctSigned}% exceeds the maximum ±${policy.maxChangePct}% per change.`,
            }),
      });

      if (!withinChangePct) {
        return {
          passed: false,
          policy,
          checks,
          blockingReason: `Budget change of ${actualPctSigned >= 0 ? '+' : ''}${actualPctSigned}% exceeds the maximum ±${policy.maxChangePct}% per change.`,
          blockingDetails: {
            rule: 'maxChangePct',
            limitPct: policy.maxChangePct,
            actualPct: actualPctSigned,
          },
        };
      }
    }

    checks.push({
      rule: 'requireApproval',
      passed: true,
      note: policy.requireApproval
        ? 'Approval required before publish.'
        : 'Approval not required by policy.',
    });

    return { passed: true, policy, checks };
  }

  async evaluateActivation(params: {
    accountId: string;
    platform: Platform;
    confirm?: boolean;
  }): Promise<{ passed: boolean; reason?: string; details?: Record<string, unknown> }> {
    const policy = await this.resolvePolicy(params.accountId, params.platform);
    if (policy.enabled && policy.requireActivateConfirm && params.confirm !== true) {
      return {
        passed: false,
        reason: 'Explicit confirmation (confirm: true) is required to activate a live entity.',
        details: { rule: 'requireActivateConfirm', required: true },
      };
    }
    return { passed: true };
  }

  async evaluateBidChange(params: {
    accountId: string;
    accountCurrency: string;
    platform: Platform;
    proposedCurrency?: string;
    currentBidMicros?: bigint | null;
    proposedBidMicros?: bigint;
    targetRoas?: number;
  }): Promise<BudgetGuardrailEvaluation> {
    const policy = await this.resolvePolicy(params.accountId, params.platform);
    const checks: GuardrailCheckItem[] = [];
    const proposedCurrency = params.proposedCurrency ?? params.accountCurrency;

    const currencyMatchesAccount = proposedCurrency === params.accountCurrency;
    checks.push({
      rule: 'currencyMatch',
      passed: currencyMatchesAccount,
      ...(currencyMatchesAccount
        ? {}
        : {
            message: `Currency ${proposedCurrency} does not match account currency ${params.accountCurrency}.`,
          }),
    });
    if (!currencyMatchesAccount) {
      return {
        passed: false,
        policy,
        checks,
        blockingReason: `Currency mismatch: ${proposedCurrency} != ${params.accountCurrency}`,
        blockingDetails: {
          rule: 'currencyMatch',
          expectedCurrency: params.accountCurrency,
          actualCurrency: proposedCurrency,
        },
      };
    }

    if (!policy.enabled) {
      checks.push({
        rule: 'policyDisabled',
        passed: true,
        note: 'Guardrail policy is disabled for this scope.',
      });
      return { passed: true, policy, checks };
    }

    if (params.targetRoas !== undefined) {
      const roasOk = params.targetRoas >= 0.1 && params.targetRoas <= 100;
      checks.push({
        rule: 'targetRoasBounds',
        passed: roasOk,
        ...(roasOk ? {} : { message: `targetRoas ${params.targetRoas} must be between 0.1 and 100.` }),
      });
      if (!roasOk) {
        return {
          passed: false,
          policy,
          checks,
          blockingReason: `targetRoas ${params.targetRoas} is outside safe bounds [0.1, 100].`,
          blockingDetails: { rule: 'targetRoasBounds', targetRoas: params.targetRoas },
        };
      }
    }

    if (params.proposedBidMicros !== undefined) {
      const withinBidCap =
        params.proposedBidMicros > 0n && params.proposedBidMicros <= policy.maxDailyBudgetMicros;
      checks.push({
        rule: 'maxBidCap',
        passed: withinBidCap,
        limitMicros: policy.maxDailyBudgetMicros.toString(),
        actualMicros: params.proposedBidMicros.toString(),
        ...(withinBidCap
          ? {}
          : {
              message: `Bid ${formatMoney(params.proposedBidMicros, params.accountCurrency)} exceeds max daily budget cap ${formatMoney(policy.maxDailyBudgetMicros, params.accountCurrency)}.`,
            }),
      });
      if (!withinBidCap) {
        return {
          passed: false,
          policy,
          checks,
          blockingReason: `Bid ${formatMoney(params.proposedBidMicros, params.accountCurrency)} exceeds max cap ${formatMoney(policy.maxDailyBudgetMicros, params.accountCurrency)}.`,
          blockingDetails: {
            rule: 'maxBidCap',
            limitMicros: policy.maxDailyBudgetMicros.toString(),
            actualMicros: params.proposedBidMicros.toString(),
          },
        };
      }

      if (params.currentBidMicros !== undefined && params.currentBidMicros !== null && params.currentBidMicros > 0n) {
        const diff = params.proposedBidMicros - params.currentBidMicros;
        const absDiff = diff < 0n ? -diff : diff;
        const maxAllowedDiffX100 = params.currentBidMicros * BigInt(policy.maxChangePct);
        const actualDiffX100 = absDiff * 100n;
        const actualPctSigned =
          Math.round(Number((diff * 10_000n) / params.currentBidMicros)) / 100;

        const withinChangePct = actualDiffX100 <= maxAllowedDiffX100;
        checks.push({
          rule: 'maxBidChangePct',
          passed: withinChangePct,
          limitPct: policy.maxChangePct,
          actualPct: actualPctSigned,
          ...(withinChangePct
            ? {}
            : {
                message: `Bid change of ${actualPctSigned >= 0 ? '+' : ''}${actualPctSigned}% exceeds the maximum ±${policy.maxChangePct}% per change.`,
              }),
        });
        if (!withinChangePct) {
          return {
            passed: false,
            policy,
            checks,
            blockingReason: `Bid change of ${actualPctSigned >= 0 ? '+' : ''}${actualPctSigned}% exceeds the maximum ±${policy.maxChangePct}% per change.`,
            blockingDetails: {
              rule: 'maxBidChangePct',
              limitPct: policy.maxChangePct,
              actualPct: actualPctSigned,
            },
          };
        }
      }
    }

    return { passed: true, policy, checks };
  }

  private mapExchangeRate(row: ExchangeRate): ExchangeRateItem {
    return {
      id: row.id,
      fromCurrency: row.fromCurrency,
      toCurrency: row.toCurrency,
      rateMicros: row.rateMicros.toString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listExchangeRates(): Promise<ExchangeRatesListResponse> {
    const rows = await this.repo.listExchangeRates();
    return {
      workspaceCurrency: this.envConfig.WORKSPACE_CURRENCY,
      data: rows.map((r) => this.mapExchangeRate(r)),
    };
  }

  async upsertExchangeRate(
    body: UpsertExchangeRateRequest,
    ctx: RequestContext,
  ): Promise<ExchangeRateItem> {
    if (body.fromCurrency === body.toCurrency) {
      throw new ValidationError('fromCurrency and toCurrency must be different.');
    }

    const saved = await this.repo.upsertExchangeRate(body);
    const mapped = this.mapExchangeRate(saved);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'exchange_rate.upsert',
      entityType: 'EXCHANGE_RATE',
      entityId: saved.id,
      platform: null,
      mode: this.envConfig.MODE.toUpperCase() as DbMode,
      outcome: 'SUCCESS',
      after: mapped,
    });

    return mapped;
  }

  private mapBudgetPlan(row: BudgetPlan): BudgetPlanItem {
    return {
      id: row.id,
      yearMonth: row.yearMonth,
      platform: row.platform,
      accountId: row.accountId,
      currency: row.currency,
      monthlyBudgetMicros: row.monthlyBudgetMicros.toString(),
      targetMarginPct: row.targetMarginPct !== null ? Number(row.targetMarginPct) : null,
      vatTaxPct: Number(row.vatTaxPct),
      defaultShippingCostMicros: row.defaultShippingCostMicros.toString(),
      paymentGatewayFeePct: Number(row.paymentGatewayFeePct),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listBudgetPlans(yearMonth?: string): Promise<BudgetsListResponse> {
    const rows = await this.repo.listBudgetPlans(yearMonth);
    return {
      workspaceCurrency: this.envConfig.WORKSPACE_CURRENCY,
      data: rows.map((r) => this.mapBudgetPlan(r)),
    };
  }

  async upsertBudgetPlan(
    body: UpsertBudgetPlanRequest,
    ctx: RequestContext,
  ): Promise<BudgetPlanItem> {
    const { before, saved } = await this.repo.upsertBudgetPlan(body);
    const mapped = this.mapBudgetPlan(saved);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'budget_plan.upsert',
      entityType: 'BUDGET_PLAN',
      entityId: saved.id,
      platform: saved.platform,
      mode: this.envConfig.MODE.toUpperCase() as DbMode,
      outcome: 'SUCCESS',
      before: before ? this.mapBudgetPlan(before) : null,
      after: mapped,
    });

    return mapped;
  }
}
