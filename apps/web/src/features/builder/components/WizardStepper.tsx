import { AlertCircle, Check } from 'lucide-react';
import React from 'react';
import { cn } from '@/shared/utils/cn';

export interface WizardStepMeta {
  id: number;
  label: string;
  description: string;
}

export function WizardStepper({
  steps,
  currentStep,
  errorCounts,
  onStepClick,
}: {
  steps: WizardStepMeta[];
  currentStep: number;
  errorCounts?: Record<number, number>;
  onStepClick: (stepId: number) => void;
}): React.ReactElement {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
      {steps.map((step) => {
        const isDone = currentStep > step.id;
        const isActive = currentStep === step.id;
        const errCount = errorCounts?.[step.id] ?? 0;
        const hasError = errCount > 0;
        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onStepClick(step.id)}
            className={cn(
              'flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors',
              isActive
                ? 'border-primary bg-primary/10 text-foreground'
                : hasError
                  ? 'border-rose-500/40 bg-rose-500/5 text-foreground hover:bg-muted/40'
                  : isDone
                    ? 'border-emerald-500/30 bg-emerald-500/5 text-foreground hover:bg-muted/40'
                    : 'border-border bg-card/50 text-muted-foreground hover:bg-muted/40',
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  isActive
                    ? 'border-primary bg-primary text-primary-foreground'
                    : hasError
                      ? 'border-rose-500 bg-rose-500/15 text-rose-500'
                      : isDone
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : 'border-border text-muted-foreground',
                )}
              >
                {hasError ? (
                  <AlertCircle className="h-3.5 w-3.5" />
                ) : isDone ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  step.id
                )}
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{step.label}</div>
                <div className="truncate text-[10px] text-muted-foreground">
                  {step.description}
                </div>
              </div>
            </div>
            {hasError && (
              <span className="shrink-0 rounded-full bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-500">
                {errCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
