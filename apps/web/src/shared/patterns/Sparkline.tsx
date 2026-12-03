import React, { useId } from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';

export interface SparklinePoint {
  date: string;
  value: number;
}

export function Sparkline({
  data,
  color = '#6366f1',
}: {
  data: SparklinePoint[];
  color?: string;
}): React.ReactElement | null {
  const gradientId = useId();
  if (!data || data.length === 0) {
    return null;
  }

  return (
    <div className="h-9 w-24 shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={1.75}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
