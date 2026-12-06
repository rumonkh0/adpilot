import type { AnnotationItem, TimeseriesResponse } from '@adpilot/shared';
import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PLATFORM_REGISTRY } from '@/core/config/platforms';
import {
  decimalToChartNumber,
  fmtDecimal,
  fmtInt,
  fmtMoney,
  fmtMoneyCompact,
  fmtPct,
  fmtRoas,
  fmtShortDate,
  microsToChartNumber,
} from '@/shared/utils/format';

export type TimeseriesMetricKey =
  | 'costMicros'
  | 'conversionValueMicros'
  | 'conversions'
  | 'roas'
  | 'impressions'
  | 'clicks'
  | 'ctr'
  | 'cpcMicros'
  | 'cpmMicros'
  | 'cpaMicros';

type TimeseriesPoint = TimeseriesResponse['series'][number];

interface ChartDatum {
  date: string;
  google?: number;
  meta?: number;
  total?: number;
  previous?: number;
  rawGoogle?: TimeseriesPoint;
  rawMeta?: TimeseriesPoint;
  rawTotal?: TimeseriesPoint;
  rawPrevious?: TimeseriesPoint;
  annotationText?: string;
}

function pointMetricToChartNumber(point: TimeseriesPoint, metric: TimeseriesMetricKey): number | undefined {
  switch (metric) {
    case 'costMicros':
      return microsToChartNumber(point.costMicros);
    case 'conversionValueMicros':
      return microsToChartNumber(point.conversionValueMicros);
    case 'cpcMicros':
      return microsToChartNumber(point.cpcMicros);
    case 'cpmMicros':
      return microsToChartNumber(point.cpmMicros);
    case 'cpaMicros':
      return point.cpaMicros === null ? undefined : microsToChartNumber(point.cpaMicros);
    case 'conversions':
      return decimalToChartNumber(point.conversions);
    case 'roas':
      return point.roas;
    case 'impressions':
      return point.impressions;
    case 'clicks':
      return point.clicks;
    case 'ctr':
      return point.ctr * 100;
  }
}

function formatPointMetric(
  point: TimeseriesPoint,
  metric: TimeseriesMetricKey,
  currency: string,
): string {
  switch (metric) {
    case 'costMicros':
      return fmtMoney(point.costMicros, currency);
    case 'conversionValueMicros':
      return fmtMoney(point.conversionValueMicros, currency);
    case 'cpcMicros':
      return fmtMoney(point.cpcMicros, currency);
    case 'cpmMicros':
      return fmtMoney(point.cpmMicros, currency);
    case 'cpaMicros':
      return point.cpaMicros === null ? '—' : fmtMoney(point.cpaMicros, currency);
    case 'conversions':
      return fmtDecimal(point.conversions);
    case 'roas':
      return fmtRoas(point.roas);
    case 'impressions':
      return fmtInt(point.impressions);
    case 'clicks':
      return fmtInt(point.clicks);
    case 'ctr':
      return fmtPct(point.ctr);
  }
}

export function TimeseriesChart({
  series,
  previousSeries = [],
  annotations = [],
  currency,
  metric,
  groupByPlatform = false,
  period,
}: {
  series: TimeseriesPoint[];
  previousSeries?: TimeseriesPoint[];
  annotations?: AnnotationItem[];
  currency: string;
  metric: TimeseriesMetricKey;
  groupByPlatform?: boolean;
  period?: TimeseriesResponse['period'];
}): React.ReactElement {
  const annotationByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const ann of annotations) {
      const existing = map.get(ann.date) ?? [];
      existing.push(ann.text);
      map.set(ann.date, existing);
    }
    return map;
  }, [annotations]);

  const chartData = useMemo<ChartDatum[]>(() => {
    const byDate = new Map<string, ChartDatum>();

    for (const pt of series) {
      const entry = byDate.get(pt.date) ?? {
        date: pt.date,
        annotationText: annotationByDate.get(pt.date)?.join(' · '),
      };
      const val = pointMetricToChartNumber(pt, metric);
      if (groupByPlatform && pt.platform === 'GOOGLE') {
        entry.google = val;
        entry.rawGoogle = pt;
      } else if (groupByPlatform && pt.platform === 'META') {
        entry.meta = val;
        entry.rawMeta = pt;
      } else {
        entry.total = val;
        entry.rawTotal = pt;
      }
      byDate.set(pt.date, entry);
    }

    const prevAggByDate = new Map(previousSeries.map((pt) => [pt.date, pt]));
    const prevDates = Array.from(prevAggByDate.keys()).sort();

    const startMs = period ? Date.parse(period.from) : 0;
    const endMs = period ? Date.parse(period.to) : 0;
    const dayMs = 86_400_000;
    const dateCount = (endMs - startMs) / dayMs + 1;
    const sortedDates = period && dateCount > 0 && dateCount <= 366
      ? Array.from({ length: dateCount }, (_, idx) =>
          new Date(startMs + dayMs * idx).toISOString().slice(0, 10),
        )
      : Array.from(byDate.keys()).sort();

    return sortedDates.map((date, idx) => {
      const datum: ChartDatum = byDate.get(date) ?? { date };
      const prevDate = period && dateCount > 0
        ? new Date(Date.parse(date) - dateCount * dayMs).toISOString().slice(0, 10)
        : prevDates[idx];
      const prevPoint = prevDate ? prevAggByDate.get(prevDate) : undefined;
      if (prevPoint && !groupByPlatform) {
        datum.previous = pointMetricToChartNumber(prevPoint, metric);
        datum.rawPrevious = prevPoint;
      }
      return datum;
    });
  }, [series, previousSeries, metric, groupByPlatform, annotationByDate, period]);

  const annotationDates = useMemo(
    () =>
      annotations
        .map((a) => a.date)
        .filter((d, i, arr) => arr.indexOf(d) === i),
    [annotations],
  );

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={fmtShortDate}
          tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
          axisLine={false}
          tickLine={false}
          minTickGap={24}
        />
        <YAxis
          tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
          axisLine={false}
          tickLine={false}
          width={64}
          tickFormatter={(val: number) => {
            if (metric === 'ctr') return `${val.toFixed(1)}%`;
            if (metric === 'roas') return `${val.toFixed(1)}x`;
            if (
              metric === 'costMicros' ||
              metric === 'conversionValueMicros' ||
              metric === 'cpcMicros' ||
              metric === 'cpmMicros' ||
              metric === 'cpaMicros'
            ) {
              const approxMicros = BigInt(Math.round(val * 1_000_000));
              return fmtMoneyCompact(approxMicros, currency).replace(`${currency} `, '');
            }
            return fmtInt(val);
          }}
        />
        <RechartsTooltip
          content={({ active, payload }) => {
            if (!active || !payload || payload.length === 0) {
              return null;
            }
            const datum = payload[0]?.payload as ChartDatum | undefined;
            if (!datum) {
              return null;
            }
            return (
              <div className="space-y-1.5 rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                <div className="font-medium text-foreground">{fmtShortDate(datum.date)}</div>
                {datum.rawGoogle && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: PLATFORM_REGISTRY.GOOGLE.color }}
                      />
                      Google
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatPointMetric(datum.rawGoogle, metric, currency)}
                    </span>
                  </div>
                )}
                {datum.rawMeta && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: PLATFORM_REGISTRY.META.color }}
                      />
                      Meta
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatPointMetric(datum.rawMeta, metric, currency)}
                    </span>
                  </div>
                )}
                {datum.rawTotal && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">Current</span>
                    <span className="font-medium tabular-nums">
                      {formatPointMetric(datum.rawTotal, metric, currency)}
                    </span>
                  </div>
                )}
                {datum.rawPrevious && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">Previous</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatPointMetric(datum.rawPrevious, metric, currency)}
                    </span>
                  </div>
                )}
                {datum.annotationText && (
                  <div className="border-t border-border pt-1 text-[11px] text-amber-400">
                    Note: {datum.annotationText}
                  </div>
                )}
              </div>
            );
          }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />

        {annotationDates.map((date) => (
          <ReferenceLine
            key={date}
            x={date}
            stroke="#f59e0b"
            strokeDasharray="3 3"
            strokeOpacity={0.7}
          />
        ))}

        {groupByPlatform ? (
          <>
            <Line
              type="monotone"
              dataKey="google"
              name={PLATFORM_REGISTRY.GOOGLE.label}
              stroke={PLATFORM_REGISTRY.GOOGLE.color}
              strokeWidth={2}
              dot={period ? { r: 2 } : false}
              activeDot={{ r: 4 }}
            />
            <Line
              type="monotone"
              dataKey="meta"
              name={PLATFORM_REGISTRY.META.label}
              stroke={PLATFORM_REGISTRY.META.color}
              strokeWidth={2}
              dot={period ? { r: 2 } : false}
              activeDot={{ r: 4 }}
            />
          </>
        ) : (
          <>
            <Line
              type="monotone"
              dataKey="total"
              name="Current period"
              stroke="#6366f1"
              strokeWidth={2}
              dot={period ? { r: 2 } : false}
              activeDot={{ r: 4 }}
            />
            {previousSeries.length > 0 && (
              <Line
                type="monotone"
                dataKey="previous"
                name="Previous period"
                stroke="#71717a"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={period ? { r: 2 } : false}
              />
            )}
          </>
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}
