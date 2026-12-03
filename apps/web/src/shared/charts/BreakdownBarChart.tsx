import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface BreakdownBarItem {
  label: string;
  value: number;
  formattedValue: string;
  secondaryText?: string;
}

export function BreakdownBarChart({
  items,
  color = '#6366f1',
}: {
  items: BreakdownBarItem[];
  color?: string;
}): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={items}
        layout="vertical"
        margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={125}
          tick={{ fontSize: 11, fill: 'hsl(var(--foreground))' }}
          axisLine={false}
          tickLine={false}
        />
        <RechartsTooltip
          cursor={{ fill: 'hsl(var(--muted) / 0.4)' }}
          content={({ active, payload }) => {
            if (!active || !payload || payload.length === 0) return null;
            const item = payload[0]?.payload as BreakdownBarItem | undefined;
            if (!item) return null;
            return (
              <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                <div className="font-medium text-foreground">{item.label}</div>
                <div className="mt-0.5 font-semibold tabular-nums">{item.formattedValue}</div>
                {item.secondaryText && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {item.secondaryText}
                  </div>
                )}
              </div>
            );
          }}
        />
        <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}
