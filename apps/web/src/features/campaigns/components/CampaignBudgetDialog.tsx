import React, { useEffect, useState } from 'react';
import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import { fmtMoney, microsToDecimalInput } from '@/shared/utils/format';
import { ConfirmWriteDialog, MoneyInput, tryDecimalToMicrosString } from '@/shared/writes';
import { useUpdateAdGroupBudgetMutation, useUpdateCampaignBudgetMutation } from '../queries';

export function CampaignBudgetDialog({
  open,
  onOpenChange,
  entityType = 'CAMPAIGN',
  entityId,
  entityName,
  currency,
  currentDailyBudgetMicros,
  currentLifetimeBudgetMicros,
  campaignIdForInvalidation,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType?: 'CAMPAIGN' | 'AD_GROUP';
  entityId: string;
  entityName: string;
  currency: string;
  currentDailyBudgetMicros: string | null;
  currentLifetimeBudgetMicros?: string | null;
  campaignIdForInvalidation?: string;
}): React.ReactElement {
  const campaignBudgetMutation = useUpdateCampaignBudgetMutation(entityId);
  const adGroupBudgetMutation = useUpdateAdGroupBudgetMutation(campaignIdForInvalidation);

  const initialKind: 'DAILY' | 'LIFETIME' =
    !currentDailyBudgetMicros && currentLifetimeBudgetMicros ? 'LIFETIME' : 'DAILY';

  const [budgetKind, setBudgetKind] = useState<'DAILY' | 'LIFETIME'>(initialKind);
  const [amountInput, setAmountInput] = useState('');

  useEffect(() => {
    if (open) {
      const kind =
        !currentDailyBudgetMicros && currentLifetimeBudgetMicros ? 'LIFETIME' : 'DAILY';
      setBudgetKind(kind);
      const sourceMicros =
        kind === 'LIFETIME' ? currentLifetimeBudgetMicros : currentDailyBudgetMicros;
      setAmountInput(sourceMicros ? microsToDecimalInput(sourceMicros) : '');
    }
  }, [open, currentDailyBudgetMicros, currentLifetimeBudgetMicros]);

  const currentMicros =
    budgetKind === 'LIFETIME' ? (currentLifetimeBudgetMicros ?? null) : currentDailyBudgetMicros;
  const proposedMicros = tryDecimalToMicrosString(amountInput);
  const isValidAmount = proposedMicros !== null && BigInt(proposedMicros) > 0n;

  const handleConfirm = async (reason: string) => {
    if (!proposedMicros) return;

    if (entityType === 'AD_GROUP') {
      await adGroupBudgetMutation.mutateAsync({
        adGroupId: entityId,
        body: {
          ...(budgetKind === 'LIFETIME'
            ? { lifetimeBudgetMicros: proposedMicros }
            : { dailyBudgetMicros: proposedMicros }),
          currency,
          reason,
        },
      });
      return;
    }

    await campaignBudgetMutation.mutateAsync({
      ...(budgetKind === 'LIFETIME'
        ? { lifetimeBudgetMicros: proposedMicros }
        : { dailyBudgetMicros: proposedMicros }),
      currency,
      reason,
    });
  };

  return (
    <ConfirmWriteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Update Budget — ${entityName}`}
      description="Proposed changes are verified against account spending cap and max-change-% guardrails."
      currency={currency}
      submitDisabled={!isValidAmount}
      diffRows={[
        {
          label: budgetKind === 'LIFETIME' ? 'Lifetime Budget' : 'Daily Budget',
          before: currentMicros ? fmtMoney(currentMicros, currency) : 'Not set',
          after: isValidAmount ? fmtMoney(proposedMicros, currency) : 'Invalid amount',
        },
      ]}
      confirmLabel="Apply Budget"
      successToastMessage={`Budget updated for "${entityName}".`}
      onConfirm={handleConfirm}
    >
      <div className="space-y-3">
        {currentLifetimeBudgetMicros !== undefined && (
          <div className="space-y-1.5">
            <Label>Budget Type</Label>
            <Select
              value={budgetKind}
              onValueChange={(v) => {
                const nextKind = v as 'DAILY' | 'LIFETIME';
                setBudgetKind(nextKind);
                const src =
                  nextKind === 'LIFETIME'
                    ? currentLifetimeBudgetMicros
                    : currentDailyBudgetMicros;
                setAmountInput(src ? microsToDecimalInput(src) : '');
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DAILY">Daily Budget</SelectItem>
                <SelectItem value="LIFETIME">Lifetime Budget</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="budget-amount-input">
            New {budgetKind === 'LIFETIME' ? 'Lifetime' : 'Daily'} Budget ({currency})
          </Label>
          <MoneyInput
            id="budget-amount-input"
            currency={currency}
            value={amountInput}
            onChange={setAmountInput}
            error={
              amountInput.length > 0 && !isValidAmount
                ? 'Enter a positive decimal amount (e.g. 25.00).'
                : undefined
            }
          />
        </div>
      </div>
    </ConfirmWriteDialog>
  );
}
