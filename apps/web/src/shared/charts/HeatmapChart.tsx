import React, { useMemo } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui';

export interface HeatmapCell {
  key: string; // e.g. "mon|14"
  value: number;
  formattedValue: string;
}

const DAYS: Array<{ key: string; label: string }> = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));

export function HeatmapChart({
  cells,
  accentColor = '#4285F4',
}: {
  cells: HeatmapCell[];
  accentColor?: string;
}): React.ReactElement {
  const { map, maxVal } = useMemo(() => {
    const m = new Map<string, HeatmapCell>();
    let max = 0;
    for (const c of cells) {
      m.set(c.key.toLowerCase(), c);
      if (c.value > max) max = c.value;
    }
    return { map: m, maxVal: max || 1 };
  }, [cells]);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[680px] space-y-1">
        <div className="grid grid-cols-[48px_repeat(24,minmax(0,1fr))] gap-1 text-[10px] text-muted-foreground">
          <div />
          {HOURS.map((h) => (
            <div key={h} className="text-center tabular-nums">
              {h}
            </div>
          ))}
        </div>

        {DAYS.map((day) => (
          <div
            key={day.key}
            className="grid grid-cols-[48px_repeat(24,minmax(0,1fr))] items-center gap-1"
          >
            <div className="text-[11px] font-medium text-muted-foreground">{day.label}</div>
            {HOURS.map((hour) => {
              const cell = map.get(`${day.key}|${hour}`);
              const ratio = cell ? Math.min(1, Math.max(0.08, cell.value / maxVal)) : 0;

              return (
                <Tooltip key={`${day.key}|${hour}`}>
                  <TooltipTrigger asChild>
                    <div
                      className="h-6 rounded-sm border border-border/40 transition-transform hover:scale-105"
                      style={{
                        backgroundColor: cell ? accentColor : 'hsl(var(--muted) / 0.3)',
                        opacity: cell ? ratio : 0.4,
                      }}
                    />
                  </TooltipTrigger>
                  <TooltipContent>
                    <div className="font-medium">
                      {day.label} {hour}:00
                    </div>
                    <div className="tabular-nums text-muted-foreground">
                      {cell ? cell.formattedValue : 'No data'}
                    </div>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
