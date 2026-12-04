import {
  CreateGuardrailPolicyRequest,
  parseMicros,
  Platform,
  UpdateGuardrailPolicyRequest,
  UpsertExchangeRateRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { ExchangeRate, GuardrailPolicy, GuardrailScope } from '@prisma/client';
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
}
