import type { AdScheduleWindow, BiddingStrategyType, DayOfWeekEnum } from '@adpilot/shared';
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

const GOOGLE_STRATEGIES: BiddingStrategyType[] = [
  'MAXIMIZE_CONVERSIONS',
  'TARGET_CPA',
  'MAXIMIZE_CONVERSION_VALUE',
  'TARGET_ROAS',
  'MANUAL_CPC',
  'MAXIMIZE_CLICKS',
];

const META_STRATEGIES: BiddingStrategyType[] = [
  'LOWEST_COST_WITHOUT_CAP',
  'COST_CAP',
  'LOWEST_COST_WITH_BID_CAP',
];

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
  const availableStrategies = state.platform === 'GOOGLE' ? GOOGLE_STRATEGIES : META_STRATEGIES;
  const isMetaAbo =
    state.platform === 'META' &&
    state.kind === 'CAMPAIGN' &&
    state.metaAdSetBudgetMode === 'ABO' &&
    !state.metaAdvantagePlusShopping;

  const showTargetCpa =
    state.platform === 'GOOGLE' &&
    (state.biddingStrategy === 'MAXIMIZE_CONVERSIONS' || state.biddingStrategy === 'TARGET_CPA');
  const showTargetRoas =
    state.platform === 'GOOGLE' &&
    (state.biddingStrategy === 'MAXIMIZE_CONVERSION_VALUE' ||
      state.biddingStrategy === 'TARGET_ROAS');
  const showMetaBidCap =
    state.platform === 'META' &&
    (state.biddingStrategy === 'COST_CAP' || state.biddingStrategy === 'LOWEST_COST_WITH_BID_CAP');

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

  const updateAdSetBudget = (
    idx: number,
    patch: { budgetKind?: 'DAILY' | 'LIFETIME'; budgetAmount?: string; bidAmount?: string },
  ) => {
    onChange({
      ...state,
      metaAdSets: state.metaAdSets.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  return (
    <SectionCard
      title="Step 2 · Budget, Bidding & Dayparting"
      description="All budgets are checked against account spending caps during validation"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {!isMetaAbo && (
          <>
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
                {state.platform === 'META' && state.kind === 'CAMPAIGN' ? 'Campaign (CBO) ' : ''}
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
          </>
        )}

        {(state.kind === 'CAMPAIGN' || state.platform === 'META') && (
          <div className="space-y-1.5">
            <Label>Bidding Strategy ({state.platform})</Label>
            <Select
              value={
                availableStrategies.includes(state.biddingStrategy)
                  ? state.biddingStrategy
                  : availableStrategies[0]
              }
              onValueChange={(v) =>
                onChange({ ...state, biddingStrategy: v as BiddingStrategyType })
              }
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableStrategies.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {showTargetCpa && (
          <div className="space-y-1.5">
            <Label htmlFor="builder-target-cpa">
              Target CPA ({state.currency}){' '}
              {state.biddingStrategy === 'MAXIMIZE_CONVERSIONS' ? '(optional)' : '(required)'}
            </Label>
            <MoneyInput
              id="builder-target-cpa"
              currency={state.currency}
              value={state.targetCpa}
              onChange={(val) => onChange({ ...state, targetCpa: val })}
              placeholder="5.00"
            />
          </div>
        )}

        {showTargetRoas && (
          <div className="space-y-1.5">
            <Label htmlFor="builder-target-roas">
              Target ROAS Ratio (e.g. 3.5 = 350%){' '}
              {state.biddingStrategy === 'MAXIMIZE_CONVERSION_VALUE' ? '(optional)' : '(required)'}
            </Label>
            <Input
              id="builder-target-roas"
              value={state.targetRoas}
              onChange={(e) => onChange({ ...state, targetRoas: e.target.value })}
              placeholder="3.5"
            />
          </div>
        )}

        {showMetaBidCap && state.metaAdSets.length === 1 && (
          <div className="space-y-1.5">
            <Label htmlFor="builder-meta-bid-cap">
              {state.biddingStrategy === 'COST_CAP' ? 'Target Cost Cap' : 'Maximum Bid Cap'} (
              {state.currency})
            </Label>
            <MoneyInput
              id="builder-meta-bid-cap"
              currency={state.currency}
              value={state.metaAdSets[0]?.bidAmount ?? ''}
              onChange={(val) => updateAdSetBudget(0, { bidAmount: val })}
              placeholder="1.50"
            />
          </div>
        )}

        {state.kind === 'CAMPAIGN' && (
          <div className="space-y-1.5">
            <Label htmlFor="builder-end-date">
              End Date {state.budgetKind === 'LIFETIME' ? '(required for lifetime)' : '(optional)'}
            </Label>
            <Input
              id="builder-end-date"
              type="date"
              value={state.endDate}
              onChange={(e) => onChange({ ...state, endDate: e.target.value })}
            />
          </div>
        )}
      </div>

      {(isMetaAbo || (showMetaBidCap && state.metaAdSets.length > 1)) && (
        <div className="mt-5 space-y-3 border-t border-border pt-4">
          <div>
            <div className="text-xs font-semibold text-foreground">
              Per-Ad-Set {isMetaAbo ? 'ABO Budgets' : 'Bid / Cost Caps'}
            </div>
            <div className="text-[11px] text-muted-foreground">
              Configure individual budgets or bid limits for each Ad Set in this campaign
            </div>
          </div>

          {state.metaAdSets.map((s, idx) => {
            const setMicros = tryDecimalToMicrosString(s.budgetAmount);
            const setBudgetValid = setMicros !== null && BigInt(setMicros) > 0n;
            return (
              <div
                key={s.id}
                className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/15 p-3 md:grid-cols-3"
              >
                <div className="flex items-center text-xs font-medium text-foreground">
                  #{idx + 1} · {s.name || `Ad Set ${idx + 1}`}
                </div>

                {isMetaAbo && (
                  <>
                    <Select
                      value={s.budgetKind}
                      onValueChange={(v) =>
                        updateAdSetBudget(idx, { budgetKind: v as 'DAILY' | 'LIFETIME' })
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

                    <MoneyInput
                      currency={state.currency}
                      value={s.budgetAmount}
                      onChange={(val) => updateAdSetBudget(idx, { budgetAmount: val })}
                      error={!setBudgetValid ? 'Positive budget required.' : undefined}
                    />
                  </>
                )}

                {showMetaBidCap && state.metaAdSets.length > 1 && (
                  <MoneyInput
                    currency={state.currency}
                    value={s.bidAmount}
                    onChange={(val) => updateAdSetBudget(idx, { bidAmount: val })}
                    placeholder="Bid / Cost Cap"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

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
