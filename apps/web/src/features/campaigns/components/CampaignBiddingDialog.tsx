import { BiddingStrategySchema, type BiddingStrategyType } from '@adpilot/shared';
import React, { useEffect, useState } from 'react';
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtMoney, microsToDecimalInput } from '@/shared/utils/format';
import { ConfirmWriteDialog, MoneyInput, tryDecimalToMicrosString } from '@/shared/writes';
import { useUpdateCampaignBiddingMutation } from '../queries';

const STRATEGIES = BiddingStrategySchema.options;

export function CampaignBiddingDialog({
  open,
  onOpenChange,
  campaignId,
  campaignName,
  currency,
  currentStrategy,
  platformConfig,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  campaignName: string;
  currency: string;
  currentStrategy: string | null;
  platformConfig: unknown;
}): React.ReactElement {
  const biddingMutation = useUpdateCampaignBiddingMutation(campaignId);

  const [strategy, setStrategy] = useState<BiddingStrategyType>('MAXIMIZE_CONVERSIONS');
  const [targetCpaInput, setTargetCpaInput] = useState('');
  const [targetRoasInput, setTargetRoasInput] = useState('');

  useEffect(() => {
    if (!open) return;
    const parsedStrategy = BiddingStrategySchema.safeParse(currentStrategy);
    setStrategy(parsedStrategy.success ? parsedStrategy.data : 'MAXIMIZE_CONVERSIONS');

    let initialCpa = '';
    let initialRoas = '';
    if (
      typeof platformConfig === 'object' &&
      platformConfig !== null &&
      !Array.isArray(platformConfig)
    ) {
      const cfg = platformConfig as Record<string, unknown>;
      const bidding = cfg['bidding'];
      if (typeof bidding === 'object' && bidding !== null && !Array.isArray(bidding)) {
        const b = bidding as Record<string, unknown>;
        if (typeof b['targetCpaMicros'] === 'string') {
          initialCpa = microsToDecimalInput(b['targetCpaMicros']);
        }
        if (typeof b['targetRoas'] === 'number') {
          initialRoas = String(b['targetRoas']);
        }
      }
    }
    setTargetCpaInput(initialCpa);
    setTargetRoasInput(initialRoas);
  }, [open, currentStrategy, platformConfig]);

  const needsCpa = strategy === 'TARGET_CPA' || strategy === 'COST_CAP';
  const needsRoas = strategy === 'TARGET_ROAS';
  const parsedCpaMicros = targetCpaInput.trim()
    ? tryDecimalToMicrosString(targetCpaInput)
    : undefined;
  const parsedRoas = targetRoasInput.trim() ? Number(targetRoasInput) : undefined;

  const cpaValid =
    !targetCpaInput.trim() || (parsedCpaMicros !== null && parsedCpaMicros !== undefined && BigInt(parsedCpaMicros) > 0n);
  const roasValid =
    !targetRoasInput.trim() ||
    (parsedRoas !== undefined && !Number.isNaN(parsedRoas) && parsedRoas >= 0.1 && parsedRoas <= 100);

  const handleConfirm = async (reason: string) => {
    await biddingMutation.mutateAsync({
      strategy,
      ...(parsedCpaMicros ? { targetCpaMicros: parsedCpaMicros, currency } : {}),
      ...(parsedRoas !== undefined && !Number.isNaN(parsedRoas) ? { targetRoas: parsedRoas } : {}),
      reason,
    });
  };

  return (
    <ConfirmWriteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Update Bidding — ${campaignName}`}
      description="Changes campaign bidding strategy and optional CPA/ROAS targets through guardrails."
      currency={currency}
      submitDisabled={!cpaValid || !roasValid}
      diffRows={[
        {
          label: 'Strategy',
          before: currentStrategy ?? 'Not set',
          after: strategy,
        },
        ...(parsedCpaMicros
          ? [
              {
                label: 'Target CPA',
                before: 'Current',
                after: fmtMoney(parsedCpaMicros, currency),
              },
            ]
          : []),
        ...(parsedRoas !== undefined && !Number.isNaN(parsedRoas)
          ? [{ label: 'Target ROAS', before: 'Current', after: `${parsedRoas}x` }]
          : []),
      ]}
      confirmLabel="Update Bidding"
      successToastMessage={`Bidding strategy updated for "${campaignName}".`}
      onConfirm={handleConfirm}
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Bidding Strategy</Label>
          <Select
            value={strategy}
            onValueChange={(v) => setStrategy(v as BiddingStrategyType)}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STRATEGIES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s.replace(/_/g, ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {(needsCpa || targetCpaInput.trim().length > 0) && (
          <div className="space-y-1.5">
            <Label htmlFor="target-cpa-input">Target CPA ({currency})</Label>
            <MoneyInput
              id="target-cpa-input"
              currency={currency}
              value={targetCpaInput}
              onChange={setTargetCpaInput}
              placeholder="12.50"
              error={!cpaValid ? 'Enter a valid positive decimal amount.' : undefined}
            />
          </div>
        )}

        {(needsRoas || targetRoasInput.trim().length > 0) && (
          <div className="space-y-1.5">
            <Label htmlFor="target-roas-input">Target ROAS (0.1 – 100)</Label>
            <Input
              id="target-roas-input"
              type="number"
              step="0.1"
              min="0.1"
              max="100"
              value={targetRoasInput}
              onChange={(e) => setTargetRoasInput(e.target.value)}
              placeholder="3.5"
            />
            {!roasValid && (
              <p className="text-xs text-rose-500">Enter a ROAS target between 0.1 and 100.</p>
            )}
          </div>
        )}
      </div>
    </ConfirmWriteDialog>
  );
}
