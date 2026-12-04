import type { OverviewResponse } from '@adpilot/shared';
import React, { useMemo } from 'react';
import { KpiCard, KpiGrid } from '@/shared/patterns';
import {
  decimalToChartNumber,
  fmtDecimal,
  fmtInt,
  fmtMoneyCompact,
  fmtPct,
  fmtRoas,
  microsToChartNumber,
} from '@/shared/utils/format';

export function OverviewKpiGrid({
  data,
  isLoading,
}: {
  data?: OverviewResponse;
  isLoading: boolean;
}): React.ReactElement {
  const spendSparkline = useMemo(
    () =>
      data?.sparklines.costMicros.map((pt) => ({
        date: pt.date,
        value: microsToChartNumber(pt.value),
      })) ?? [],
    [data],
  );

  const convSparkline = useMemo(
    () =>
      data?.sparklines.conversions.map((pt) => ({
        date: pt.date,
        value: decimalToChartNumber(pt.value),
      })) ?? [],
    [data],
  );

  const currency = data?.currency ?? 'USD';
  const totals = data?.totals;
  const delta = data?.deltaPct;

  return (
    <KpiGrid columns={5}>
      <KpiCard
        metric="costMicros"
        loading={isLoading && !totals}
        value={totals ? fmtMoneyCompact(totals.costMicros, currency) : '—'}
        deltaPct={delta?.costMicros}
        sparkline={spendSparkline}
        sparklineColor="#6366f1"
      />
      <KpiCard
        metric="conversionValueMicros"
        loading={isLoading && !totals}
        value={totals ? fmtMoneyCompact(totals.conversionValueMicros, currency) : '—'}
      />
      <KpiCard
        metric="roas"
        loading={isLoading && !totals}
        value={totals ? fmtRoas(totals.roas) : '—'}
        deltaPct={delta?.roas}
      />
      <KpiCard
        metric="conversions"
        loading={isLoading && !totals}
        value={totals ? fmtDecimal(totals.conversions) : '—'}
        deltaPct={delta?.conversions}
        sparkline={convSparkline}
        sparklineColor="#10b981"
      />
      <KpiCard
        metric="cpaMicros"
        loading={isLoading && !totals}
        value={totals ? fmtMoneyCompact(totals.cpaMicros, currency) : '—'}
      />
      <KpiCard
        metric="impressions"
        loading={isLoading && !totals}
        value={totals ? fmtInt(totals.impressions) : '—'}
      />
      <KpiCard
        metric="clicks"
        loading={isLoading && !totals}
        value={totals ? fmtInt(totals.clicks) : '—'}
        deltaPct={delta?.clicks}
      />
      <KpiCard
        metric="ctr"
        loading={isLoading && !totals}
        value={totals ? fmtPct(totals.ctr) : '—'}
      />
      <KpiCard
        metric="cpcMicros"
        loading={isLoading && !totals}
        value={totals ? fmtMoneyCompact(totals.cpcMicros, currency) : '—'}
      />
      <KpiCard
        metric="cpmMicros"
        loading={isLoading && !totals}
        value={totals ? fmtMoneyCompact(totals.cpmMicros, currency) : '—'}
      />
    </KpiGrid>
  );
}
