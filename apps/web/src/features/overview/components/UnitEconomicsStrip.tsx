import type { OverviewResponse } from '@adpilot/shared';
import React from 'react';
import { KpiCard, KpiGrid, SectionCard, SignedMoneyCell } from '@/shared/patterns';
import { Badge } from '@/shared/ui';
import { fmtInt, fmtMoneyCompact, fmtPctDirect, fmtRoas } from '@/shared/utils/format';

export function UnitEconomicsStrip({
  data,
}: {
  data?: OverviewResponse;
}): React.ReactElement | null {
  const ue = data?.unitEconomics;
  if (!data || !ue) {
    return null;
  }

  const currency = data.currency;

  return (
    <SectionCard
      title="Business Unit Economics"
      description="Recognized net order revenue, COGS, fulfillment costs, and true ad profitability (after cancelled/refunded exclusions)."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-[11px] font-normal">
            {fmtInt(ue.validOrders)} valid orders · {fmtInt(ue.cancelledOrders)} cancelled ·{' '}
            {fmtInt(ue.refundedOrders)} refunded ({fmtPctDirect(ue.cancellationRatePct, 1)})
          </Badge>
          {ue.hasEstimatedCogs && (
            <Badge variant="secondary" className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-400">
              Includes estimated COGS
            </Badge>
          )}
        </div>
      }
    >
      <KpiGrid columns={5}>
        <KpiCard
          label="Recognized Net Rev"
          value={fmtMoneyCompact(ue.netRevenueMicros, currency)}
          subValue={`Gross ${fmtMoneyCompact(ue.grossRevenueMicros, currency)}`}
        />
        <KpiCard
          metric="aovMicros"
          value={fmtMoneyCompact(ue.aovMicros, currency)}
          subValue={`${fmtInt(ue.newCustomers)} new customers`}
        />
        <KpiCard
          metric="grossProfitMicros"
          value={<SignedMoneyCell micros={ue.grossProfitMicros} currency={currency} compact />}
          subValue={`Gross Margin ${fmtPctDirect(ue.grossMarginPct, 1)}`}
        />
        <KpiCard
          metric="netProfitMicros"
          value={<SignedMoneyCell micros={ue.netProfitMicros} currency={currency} compact />}
          subValue={`Net Margin ${fmtPctDirect(ue.netMarginPct, 1)}`}
        />
        <KpiCard
          metric="poas"
          value={fmtRoas(ue.poas)}
          subValue={`MER ${fmtRoas(ue.mer)} · nCAC ${fmtMoneyCompact(ue.ncacMicros, currency)}`}
        />
      </KpiGrid>
    </SectionCard>
  );
}
