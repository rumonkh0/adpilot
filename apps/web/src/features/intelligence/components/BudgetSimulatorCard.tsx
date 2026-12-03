import type { Platform } from '@adpilot/shared';
import { Play, Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { PLATFORM_LIST } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import { DeltaChip, ErrorState, SectionCard, StatusBadge } from '@/shared/patterns';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtMoney } from '@/shared/utils/format';
import { useBudgetSimulator } from '../queries';

interface ShiftDraft {
  id: string;
  fromPlatform: Platform;
  toPlatform: Platform;
  percent: number;
}

export function BudgetSimulatorCard(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const simulator = useBudgetSimulator();

  const [shifts, setShifts] = useState<ShiftDraft[]>([
    { id: 'shift-1', fromPlatform: 'META', toPlatform: 'GOOGLE', percent: 15 },
  ]);

  const addShift = () => {
    setShifts((prev) => [
      ...prev,
      {
        id: `shift-${Date.now()}`,
        fromPlatform: 'GOOGLE',
        toPlatform: 'META',
        percent: 10,
      },
    ]);
  };

  const removeShift = (id: string) => {
    setShifts((prev) => prev.filter((s) => s.id !== id));
  };

  const updateShift = (id: string, patch: Partial<ShiftDraft>) => {
    setShifts((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleRun = () => {
    simulator.mutate({
      period: { from: filters.from, to: filters.to },
      shifts: shifts.map((s) => ({
        from: { platform: s.fromPlatform },
        to: { platform: s.toPlatform },
        percent: s.percent,
      })),
    });
  };

  const result = simulator.data;

  return (
    <SectionCard
      title="Budget Reallocation Simulator"
      description="Simulate shifting spend between channels using backend marginal return curves"
      actions={
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={addShift}>
            <Plus className="h-3.5 w-3.5" />
            Add shift
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleRun}
            disabled={simulator.isPending || shifts.length === 0}
          >
            <Play className="h-3.5 w-3.5" />
            {simulator.isPending ? 'Simulating…' : 'Simulate'}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          {shifts.map((shift, idx) => (
            <div
              key={shift.id}
              className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5"
            >
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Shift #{idx + 1}</span>
                {shifts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeShift(shift.id)}
                    className="text-muted-foreground hover:text-rose-500"
                    aria-label="Remove shift"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground">Move From</div>
                  <Select
                    value={shift.fromPlatform}
                    onValueChange={(v) => updateShift(shift.id, { fromPlatform: v as Platform })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORM_LIST.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground">Move To</div>
                  <Select
                    value={shift.toPlatform}
                    onValueChange={(v) => updateShift(shift.id, { toPlatform: v as Platform })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORM_LIST.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Budget Reallocation %</span>
                  <span className="font-semibold tabular-nums">{shift.percent}%</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={100}
                  value={shift.percent}
                  onChange={(e) =>
                    updateShift(shift.id, { percent: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          {simulator.isError && (
            <ErrorState error={simulator.error} onRetry={handleRun} title="Simulation failed" />
          )}

          {!result && !simulator.isError && (
            <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              Configure one or more channel shifts on the left and click <strong>Simulate</strong>{' '}
              to preview projected revenue impact.
            </div>
          )}

          {result && (
            <div className="space-y-4 rounded-lg border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Projected Outcome
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Confidence:</span>
                  <StatusBadge status={result.confidence} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-border bg-muted/20 p-3">
                  <div className="text-muted-foreground">Baseline Revenue</div>
                  <div className="mt-1 text-base font-semibold tabular-nums">
                    {fmtMoney(result.baseline.revenueMicros, result.currency)}
                  </div>
                  <div className="mt-0.5 tabular-nums text-muted-foreground">
                    Spend: {fmtMoney(result.baseline.spendMicros, result.currency)}
                  </div>
                </div>

                <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
                  <div className="text-muted-foreground">Projected Revenue</div>
                  <div className="mt-1 text-base font-semibold tabular-nums">
                    {fmtMoney(result.scenario.revenueMicros, result.currency)}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="tabular-nums text-foreground">
                      {fmtMoney(result.delta.revenueMicros, result.currency)}
                    </span>
                    <DeltaChip deltaPct={result.delta.revenuePct} polarity="higher_is_better" />
                  </div>
                </div>
              </div>

              {result.assumptions.length > 0 && (
                <div className="space-y-1 border-t border-border pt-3">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    Model Assumptions
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {result.assumptions.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
