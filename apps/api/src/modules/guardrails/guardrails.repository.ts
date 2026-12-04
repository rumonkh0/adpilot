import {
  CreateGuardrailPolicyRequest,
  parseMicros,
  Platform,
  UpdateGuardrailPolicyRequest,
  UpsertBudgetPlanRequest,
  UpsertExchangeRateRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { BudgetPlan, ExchangeRate, GuardrailPolicy, GuardrailScope } from '@prisma/client';
import { NotFoundError, ValidationError } from '../../common/errors/adpilot.error';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class GuardrailsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listAll(): Promise<GuardrailPolicy[]> {
    return this.prisma.guardrailPolicy.findMany({
      orderBy: [{ scope: 'asc' }, { platform: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async findById(id: string): Promise<GuardrailPolicy | null> {
    return this.prisma.guardrailPolicy.findUnique({ where: { id } });
  }

  async findCandidates(accountId: string, platform: Platform): Promise<GuardrailPolicy[]> {
    return this.prisma.guardrailPolicy.findMany({
      where: {
        OR: [
          { scope: GuardrailScope.ACCOUNT, accountId },
          { scope: GuardrailScope.PLATFORM, platform, accountId: null },
          { scope: GuardrailScope.GLOBAL, platform: null, accountId: null },
        ],
      },
    });
  }

  async create(input: CreateGuardrailPolicyRequest): Promise<GuardrailPolicy> {
    return this.prisma.guardrailPolicy.create({
      data: {
        scope: input.scope as GuardrailScope,
        platform: input.platform ?? null,
        accountId: input.accountId ?? null,
        currency: input.currency,
        maxDailyBudgetMicros: parseMicros(input.maxDailyBudgetMicros),
        maxLifetimeBudgetMicros: input.maxLifetimeBudgetMicros
          ? parseMicros(input.maxLifetimeBudgetMicros)
          : null,
        maxChangePct: input.maxChangePct,
        requireApproval: input.requireApproval,
        requireActivateConfirm: input.requireActivateConfirm,
        enabled: input.enabled,
      },
    });
  }

  async update(id: string, input: UpdateGuardrailPolicyRequest): Promise<GuardrailPolicy> {
    return this.prisma.guardrailPolicy.update({
      where: { id },
      data: {
        currency: input.currency,
        maxDailyBudgetMicros: parseMicros(input.maxDailyBudgetMicros),
        maxLifetimeBudgetMicros:
          input.maxLifetimeBudgetMicros !== undefined
            ? input.maxLifetimeBudgetMicros
              ? parseMicros(input.maxLifetimeBudgetMicros)
              : null
            : undefined,
        maxChangePct: input.maxChangePct,
        requireApproval: input.requireApproval,
        requireActivateConfirm: input.requireActivateConfirm,
        enabled: input.enabled,
      },
    });
  }

  async listExchangeRates(): Promise<ExchangeRate[]> {
    return this.prisma.exchangeRate.findMany({
      orderBy: [{ fromCurrency: 'asc' }, { toCurrency: 'asc' }],
    });
  }

  async upsertExchangeRate(input: UpsertExchangeRateRequest): Promise<ExchangeRate> {
    return this.prisma.exchangeRate.upsert({
      where: {
        fromCurrency_toCurrency: {
          fromCurrency: input.fromCurrency,
          toCurrency: input.toCurrency,
        },
      },
      update: { rateMicros: parseMicros(input.rateMicros) },
      create: {
        fromCurrency: input.fromCurrency,
        toCurrency: input.toCurrency,
        rateMicros: parseMicros(input.rateMicros),
      },
    });
  }

  async listBudgetPlans(yearMonth?: string): Promise<BudgetPlan[]> {
    return this.prisma.budgetPlan.findMany({
      where: yearMonth ? { yearMonth } : undefined,
      orderBy: [{ yearMonth: 'desc' }, { platform: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async upsertBudgetPlan(
    input: UpsertBudgetPlanRequest,
  ): Promise<{ before: BudgetPlan | null; saved: BudgetPlan }> {
    return this.prisma.$transaction(async (tx) => {
      const accountId = input.accountId ?? null;
      let platform: Platform | null = input.platform ?? null;

      if (accountId !== null) {
        const account = await tx.adAccount.findUnique({ where: { id: accountId } });
        if (!account) {
          throw new NotFoundError(`Ad account ${accountId} was not found.`);
        }
        if (platform !== null && platform !== account.platform) {
          throw new ValidationError(
            `BudgetPlan platform ${platform} does not match ad account platform ${account.platform}.`,
          );
        }
        platform = account.platform;
      }

      const existing = await tx.budgetPlan.findFirst({
        where: {
          yearMonth: input.yearMonth,
          platform,
          accountId,
        },
      });

      const payload = {
        currency: input.currency,
        monthlyBudgetMicros: parseMicros(input.monthlyBudgetMicros),
        targetMarginPct: input.targetMarginPct ?? null,
        vatTaxPct: input.vatTaxPct,
        defaultShippingCostMicros: parseMicros(input.defaultShippingCostMicros),
        paymentGatewayFeePct: input.paymentGatewayFeePct,
      };

      const saved = existing
        ? await tx.budgetPlan.update({
            where: { id: existing.id },
            data: payload,
          })
        : await tx.budgetPlan.create({
            data: {
              yearMonth: input.yearMonth,
              platform,
              accountId,
              ...payload,
            },
          });

      return { before: existing, saved };
    });
  }
}
