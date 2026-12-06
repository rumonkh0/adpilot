import type { BreakdownQueryType, BreakdownResponse, Platform } from '@adpilot/shared';
import React, { useEffect, useMemo, useState } from 'react';
import { getPlatformConfig } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { BreakdownBarChart, HeatmapChart, type BreakdownBarItem, type HeatmapCell } from '@/shared/charts';
import { ChartCard, DataTable, MoneyCell, type DataTableColumn } from '@/shared/patterns';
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
import { useChannelBreakdown } from '../queries';

type BreakdownRow = BreakdownResponse['rows'][number];
type BreakdownMetric = 'costMicros' | 'clicks' | 'conversions' | 'roas';

export function ChannelBreakdownsTab({ platform }: { platform: Platform }): React.ReactElement {
  const { filters } = useGlobalFilters();
  const cfg = getPlatformConfig(platform);

  const [type, setType] = useState<BreakdownQueryType>(
    cfg.supportedBreakdowns[0]?.type ?? 'device',
  );
  const [selectedMetric, setMetric] = useState<BreakdownMetric>('costMicros');
  const restrictConversions = platform === 'META' && ['region', 'hour_of_day', 'hour_x_day'].includes(type);
  const metric = restrictConversions && (selectedMetric === 'conversions' || selectedMetric === 'roas')
    ? 'costMicros'
    : selectedMetric;

  useEffect(() => {
    if (!cfg.supportedBreakdowns.some((b) => b.type === type)) {
      setType(cfg.supportedBreakdowns[0]?.type ?? 'device');
    }
  }, [cfg.supportedBreakdowns, type]);

  const query = useChannelBreakdown(platform, filters, type, metric);
  const data = query.data;

  const barItems = useMemo<BreakdownBarItem[]>(() => {
    if (!data || type === 'hour_x_day') return [];
    return data.rows.slice(0, 12).map((row) => {
      let value = 0;
      let formattedValue = '';
      switch (metric) {
        case 'costMicros':
          value = microsToChartNumber(row.costMicros);
          formattedValue = fmtMoneyCompact(row.costMicros, data.currency);
          break;
        case 'clicks':
          value = row.clicks;
          formattedValue = fmtInt(row.clicks);
          break;
        case 'conversions':
          value = row.conversions === null ? 0 : decimalToChartNumber(row.conversions);
          formattedValue = fmtDecimal(row.conversions);
          break;
        case 'roas':
          value = row.roas ?? 0;
          formattedValue = fmtRoas(row.roas);
          break;
      }
      return {
        label: row.value,
        value,
        formattedValue,
        secondaryText: row.conversions === null ? undefined : `ROAS ${fmtRoas(row.roas)} · ${fmtDecimal(row.conversions)} conv.`,
      };
    });
  }, [data, metric, type]);

  const heatmapCells = useMemo<HeatmapCell[]>(() => {
    if (!data || type !== 'hour_x_day') return [];
    return data.rows.map((row) => {
      let value = 0;
      let formattedValue = '';
      switch (metric) {
        case 'costMicros':
          value = microsToChartNumber(row.costMicros);
          formattedValue = fmtMoneyCompact(row.costMicros, data.currency);
          break;
        case 'clicks':
          value = row.clicks;
          formattedValue = `${fmtInt(row.clicks)} clicks`;
          break;
        case 'conversions':
          value = row.conversions === null ? 0 : decimalToChartNumber(row.conversions);
          formattedValue = `${fmtDecimal(row.conversions)} conv.`;
          break;
        case 'roas':
          value = row.roas ?? 0;
          formattedValue = `ROAS ${fmtRoas(row.roas)}`;
          break;
      }
      return { key: row.value, value, formattedValue };
    });
  }, [data, metric, type]);

  const columns = useMemo<DataTableColumn<BreakdownRow>[]>(
    () => [
      { id: 'value', header: 'Segment', accessorKey: 'value' },
      {
        id: 'costMicros',
        header: 'Spend',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.costMicros} currency={data?.currency ?? 'USD'} />
        ),
      },
      {
        id: 'impressions',
        header: 'Impr.',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.impressions),
      },
      {
        id: 'clicks',
        header: 'Clicks',
        align: 'right',
        cell: ({ row }) => fmtInt(row.original.clicks),
      },
      {
        id: 'ctr',
        header: 'CTR',
        align: 'right',
        cell: ({ row }) => fmtPct(row.original.ctr),
      },
      {
        id: 'cpcMicros',
        header: 'CPC',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.cpcMicros} currency={data?.currency ?? 'USD'} />
        ),
      },
      {
        id: 'cpmMicros',
        header: 'CPM',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.cpmMicros} currency={data?.currency ?? 'USD'} />
        ),
      },
      {
        id: 'conversions',
        header: 'Conv.',
        align: 'right',
        cell: ({ row }) => fmtDecimal(row.original.conversions),
      },
      {
        id: 'conversionValueMicros',
        header: 'Conv. Val',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.conversionValueMicros ?? undefined}
            currency={data?.currency ?? 'USD'}
            compact
          />
        ),
      },
      {
        id: 'roas',
        header: 'ROAS',
        align: 'right',
        cell: ({ row }) => <span className="font-semibold">{fmtRoas(row.original.roas)}</span>,
      },
    ],
    [data?.currency],
  );

  return (
    <div className="space-y-6">
      <ChartCard
        title="Segment Breakdown"
        description={restrictConversions ? 'Meta excludes offsite purchase data for this breakdown.' : `Analyze ${cfg.label} performance by dimension`}
        isLoading={query.isLoading && !data}
        isError={query.isError}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={!data || data.rows.length === 0}
        heightClassName={type === 'hour_x_day' ? 'h-auto' : 'h-[320px]'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={type} onValueChange={(v) => setType(v as BreakdownQueryType)}>
              <SelectTrigger className="h-8 w-[150px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cfg.supportedBreakdowns.map((b) => (
                  <SelectItem key={b.type} value={b.type}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={metric} onValueChange={(v) => setMetric(v as BreakdownMetric)}>
              <SelectTrigger className="h-8 w-[135px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="costMicros">Spend</SelectItem>
                <SelectItem value="clicks">Clicks</SelectItem>
                <SelectItem value="conversions" disabled={restrictConversions}>Conversions</SelectItem>
                <SelectItem value="roas" disabled={restrictConversions}>ROAS</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      >
        {type === 'hour_x_day' ? (
          <HeatmapChart cells={heatmapCells} accentColor={cfg.color} />
        ) : (
          <BreakdownBarChart items={barItems} color={cfg.color} />
        )}
      </ChartCard>

      {data && data.rows.length > 0 && type !== 'hour_x_day' && (
        <DataTable columns={columns} data={data.rows} isLoading={query.isLoading} />
      )}
    </div>
  );
}
