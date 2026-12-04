import type { OverviewResponse } from '@adpilot/shared';
import React, { useMemo, useState } from 'react';
import { getPlatformConfig } from '@/core/config/platforms';
import { ComparisonBarChart, type ComparisonBarItem } from '@/shared/charts';
import { MoneyCell, PlatformBadge, SectionCard } from '@/shared/patterns';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import {
  decimalToChartNumber,
  fmtDecimal,
  fmtInt,
  fmtMoneyCompact,
  fmtPct,
  fmtRoas,
  microsToChartNumber,
} from '@/shared/utils/format';

type CompareMetric =
  | 'costMicros'
  | 'conversionValueMicros'
  | 'conversions'
  | 'roas'
  | 'cpcMicros'
  | 'cpmMicros'
  | 'impressions'
  | 'clicks'
  | 'ctr';

export function PlatformComparisonCard({
  byPlatform,
  currency,
}: {
  byPlatform: OverviewResponse['byPlatform'];
  currency: string;
}): React.ReactElement {
  const [metric, setMetric] = useState<CompareMetric>('costMicros');

  const items = useMemo<ComparisonBarItem[]>(() => {
    return byPlatform.map((row) => {
      const cfg = getPlatformConfig(row.platform);
      let value = 0;
      let formattedValue = '';

      switch (metric) {
        case 'costMicros':
          value = microsToChartNumber(row.costMicros);
          formattedValue = fmtMoneyCompact(row.costMicros, currency);
          break;
        case 'conversionValueMicros':
          value = microsToChartNumber(row.conversionValueMicros);
          formattedValue = fmtMoneyCompact(row.conversionValueMicros, currency);
          break;
        case 'conversions':
          value = decimalToChartNumber(row.conversions);
          formattedValue = fmtDecimal(row.conversions);
          break;
        case 'roas':
          value = row.roas;
          formattedValue = fmtRoas(row.roas);
          break;
        case 'cpcMicros':
          value = microsToChartNumber(row.cpcMicros);
          formattedValue = fmtMoneyCompact(row.cpcMicros, currency);
          break;
        case 'cpmMicros':
          value = microsToChartNumber(row.cpmMicros);
          formattedValue = fmtMoneyCompact(row.cpmMicros, currency);
          break;
        case 'impressions':
          value = row.impressions;
          formattedValue = fmtInt(row.impressions);
          break;
        case 'clicks':
          value = row.clicks;
          formattedValue = fmtInt(row.clicks);
          break;
        case 'ctr':
          value = Number((row.ctr * 100).toFixed(2));
          formattedValue = fmtPct(row.ctr);
          break;
      }

      return { platform: row.platform, label: cfg.label, value, formattedValue };
    });
  }, [byPlatform, currency, metric]);

  return (
    <SectionCard
      title="Platform Comparison"
      description="Google Ads vs. Meta Ads performance breakdown"
      actions={
        <Select value={metric} onValueChange={(v) => setMetric(v as CompareMetric)}>
          <SelectTrigger className="h-8 w-[150px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="costMicros">Spend</SelectItem>
            <SelectItem value="conversionValueMicros">Conv. Value</SelectItem>
            <SelectItem value="conversions">Conversions</SelectItem>
            <SelectItem value="roas">ROAS</SelectItem>
            <SelectItem value="cpcMicros">CPC</SelectItem>
            <SelectItem value="cpmMicros">CPM</SelectItem>
            <SelectItem value="impressions">Impressions</SelectItem>
            <SelectItem value="clicks">Clicks</SelectItem>
            <SelectItem value="ctr">CTR %</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      <div className="h-52">
        <ComparisonBarChart items={items} />
      </div>

      <div className="mt-4 divide-y divide-border rounded-md border border-border">
        {byPlatform.map((row) => (
          <div
            key={row.platform}
            className="flex items-center justify-between gap-4 px-3 py-2.5 text-xs"
          >
            <PlatformBadge platform={row.platform} />
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span className="text-muted-foreground">
                Spend:{' '}
                <strong className="font-medium text-foreground">
                  <MoneyCell micros={row.costMicros} currency={currency} compact />
                </strong>
              </span>
              <span className="text-muted-foreground">
                Conv. Val:{' '}
                <strong className="font-medium text-foreground">
                  <MoneyCell micros={row.conversionValueMicros} currency={currency} compact />
                </strong>
              </span>
              <span className="text-muted-foreground">
                Impr: <strong className="font-medium text-foreground">{fmtInt(row.impressions)}</strong>
              </span>
              <span className="text-muted-foreground">
                Clicks: <strong className="font-medium text-foreground">{fmtInt(row.clicks)}</strong>
              </span>
              <span className="text-muted-foreground">
                CTR: <strong className="font-medium text-foreground">{fmtPct(row.ctr)}</strong>
              </span>
              <span className="text-muted-foreground">
                CPC:{' '}
                <strong className="font-medium text-foreground">
                  <MoneyCell micros={row.cpcMicros} currency={currency} compact />
                </strong>
              </span>
              <span className="text-muted-foreground">
                CPM:{' '}
                <strong className="font-medium text-foreground">
                  <MoneyCell micros={row.cpmMicros} currency={currency} compact />
                </strong>
              </span>
              <span className="text-muted-foreground">
                Conv: <strong className="font-medium text-foreground">{fmtDecimal(row.conversions)}</strong>
              </span>
              <span className="text-muted-foreground">
                ROAS: <strong className="font-medium text-foreground">{fmtRoas(row.roas)}</strong>
              </span>
            </div>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}
