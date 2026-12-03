import type { Platform } from '@adpilot/shared';
import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getPlatformConfig } from '@/core/config/platforms';

export interface ComparisonBarItem {
  platform: Platform;
  label: string;
  value: number;
  formattedValue: string;
}

export function ComparisonBarChart({
  items,
}: {
  items: ComparisonBarItem[];
}): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={items} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
          axisLine={false}
          tickLine={false}
          width={56}
        />
        <RechartsTooltip
          cursor={{ fill: 'hsl(var(--muted) / 0.4)' }}
          content={({ active, payload }) => {
            if (!active || !payload || payload.length === 0) {
              return null;
            }
            const item = payload[0]?.payload as ComparisonBarItem | undefined;
            if (!item) return null;
            return (
              <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                <div className="font-medium text-foreground">{item.label}</div>
                <div className="mt-0.5 font-semibold tabular-nums">{item.formattedValue}</div>
              </div>
            );
          }}
        />
        <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={64}>
          {items.map((item) => (
            <Cell key={item.platform} fill={getPlatformConfig(item.platform).color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
