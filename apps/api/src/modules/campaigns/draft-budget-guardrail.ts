import { DraftValidateResponse, parseMicros, Platform } from '@adpilot/shared';
import { GuardrailsService } from '../guardrails/guardrails.service';

export interface DraftBudgetGuardrailResult {
  readonly passed: boolean;
  readonly checks: DraftValidateResponse['guardrail']['checks'];
  readonly blockingReason?: string;
  readonly blockingDetails?: Record<string, unknown>;
}

export async function evaluateDraftBudgetGuardrail(
  guardrailsService: GuardrailsService,
  draft: { accountId: string; platform: Platform; account: { currency: string } },
  payload: Record<string, unknown>,
  currentBudgetMicros?: bigint | null,
): Promise<DraftBudgetGuardrailResult> {
  const budgetRaw = payload['dailyBudgetMicros'];
  const lifetimeRaw = payload['lifetimeBudgetMicros'];
  const proposedCurrency =
    typeof payload['currency'] === 'string' ? payload['currency'] : draft.account.currency;

  if (typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint') {
    const evalRes = await guardrailsService.evaluateBudget({
      accountId: draft.accountId,
      accountCurrency: draft.account.currency,
      platform: draft.platform,
      currentBudgetMicros,
      proposedBudgetMicros: parseMicros(budgetRaw),
      proposedCurrency,
      budgetKind: 'DAILY',
    });
    return {
      passed: evalRes.passed,
      checks: evalRes.checks,
      blockingReason: evalRes.blockingReason,
      blockingDetails: evalRes.blockingDetails,
    };
  }

  if (typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint') {
    const evalRes = await guardrailsService.evaluateBudget({
      accountId: draft.accountId,
      accountCurrency: draft.account.currency,
      platform: draft.platform,
      currentBudgetMicros,
      proposedBudgetMicros: parseMicros(lifetimeRaw),
      proposedCurrency,
      budgetKind: 'LIFETIME',
    });
    return {
      passed: evalRes.passed,
      checks: evalRes.checks,
      blockingReason: evalRes.blockingReason,
      blockingDetails: evalRes.blockingDetails,
    };
  }

  return { passed: true, checks: [] };
}
