import { BiddingStrategySchema, type AdScheduleWindow, type BiddingStrategyType, type DayOfWeekEnum } from '@adpilot/shared';
import { Plus, Trash2 } from 'lucide-react';
import React from 'react';
import { SectionCard } from '@/shared/patterns';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { MoneyInput, tryDecimalToMicrosString } from '@/shared/writes';
import type { BuilderState } from '../../model';

const STRATEGIES = BiddingStrategySchema.options;
const DAYS: DayOfWeekEnum[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function StepBudgetSchedule({
  state,
  onChange,
}: {
  state: BuilderState;
  onChange: (next: BuilderState) => void;
}): React.ReactElement {
  if (state.kind === 'AD') {
    return (
      <SectionCard
        title="Step 2 · Budget & Schedule"
        description="Standalone ads inherit budget and schedule from their parent Ad Group / Ad Set"
      >
        <p className="text-xs text-muted-foreground">
          No campaign budget configuration is required for a standalone Ad draft. Proceed to the
          next step to attach a creative.
        </p>
      </SectionCard>
    );
  }

  const budgetMicros = tryDecimalToMicrosString(state.budgetAmount);
  const budgetValid = budgetMicros !== null && BigInt(budgetMicros) > 0n;

  const addScheduleWindow = () => {
    const nextWindow: AdScheduleWindow = {
      dayOfWeek: 'MON',
      startHour: 9,
      endHour: 21,
    };
    onChange({ ...state, adSchedule: [...state.adSchedule, nextWindow] });
  };

  const updateWindow = (idx: number, patch: Partial<AdScheduleWindow>) => {
    const next = state.adSchedule.map((w, i) => (i === idx ? { ...w, ...patch } : w));
    onChange({ ...state, adSchedule: next });
  };

  const removeWindow = (idx: number) => {
    onChange({ ...state, adSchedule: state.adSchedule.filter((_, i) => i !== idx) });
  };

  return (
    <SectionCard
      title="Step 2 · Budget, Bidding & Dayparting"
      description="All budgets are checked against account spending caps during validation"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Budget Cadence</Label>
          <Select
            value={state.budgetKind}
            onValueChange={(v) =>
              onChange({ ...state, budgetKind: v as 'DAILY' | 'LIFETIME' })
            }
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DAILY">Daily Budget</SelectItem>
              <SelectItem value="LIFETIME">Lifetime Budget</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="builder-budget">
            {state.budgetKind === 'LIFETIME' ? 'Lifetime' : 'Daily'} Budget ({state.currency})
          </Label>
          <MoneyInput
            id="builder-budget"
            currency={state.currency}
            value={state.budgetAmount}
            onChange={(val) => onChange({ ...state, budgetAmount: val })}
            error={!budgetValid ? 'Enter a positive decimal budget amount.' : undefined}
          />
        </div>

        {state.kind === 'CAMPAIGN' && (
          <>
            <div className="space-y-1.5">
              <Label>Bidding Strategy</Label>
              <Select
                value={state.biddingStrategy}
                onValueChange={(v) =>
                  onChange({ ...state, biddingStrategy: v as BiddingStrategyType })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRATEGIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="builder-end-date">
                End Date {state.budgetKind === 'LIFETIME' ? '(recommended)' : '(optional)'}
              </Label>
              <Input
                id="builder-end-date"
                type="date"
                value={state.endDate}
                onChange={(e) => onChange({ ...state, endDate: e.target.value })}
              />
            </div>
          </>
        )}
      </div>

      {state.kind === 'CAMPAIGN' && (
        <div className="mt-6 space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-foreground">
                Ad Schedule (Optional Dayparting)
              </div>
              <div className="text-[11px] text-muted-foreground">
                Restrict delivery to high-converting hours of the week
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addScheduleWindow}>
              <Plus className="h-3.5 w-3.5" />
              Add Window
            </Button>
          </div>

          {state.adSchedule.map((w, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 rounded-md border border-border bg-muted/20 p-2.5 sm:grid-cols-[120px_1fr_1fr_auto]"
            >
              <Select
                value={w.dayOfWeek}
                onValueChange={(v) => updateWindow(idx, { dayOfWeek: v as DayOfWeekEnum })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAYS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                type="number"
                min={0}
                max={23}
                value={w.startHour}
                onChange={(e) => updateWindow(idx, { startHour: Number(e.target.value) })}
                className="h-8 text-xs"
                aria-label="Start hour"
              />

              <Input
                type="number"
                min={1}
                max={24}
                value={w.endHour}
                onChange={(e) => updateWindow(idx, { endHour: Number(e.target.value) })}
                className="h-8 text-xs"
                aria-label="End hour"
              />

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeWindow(idx)}
                aria-label="Remove schedule window"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
