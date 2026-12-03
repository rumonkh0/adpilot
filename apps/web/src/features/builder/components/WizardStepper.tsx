import { Check } from 'lucide-react';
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
  onStepClick,
}: {
  steps: WizardStepMeta[];
  currentStep: number;
  onStepClick: (stepId: number) => void;
}): React.ReactElement {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
      {steps.map((step) => {
        const isDone = currentStep > step.id;
        const isActive = currentStep === step.id;
        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onStepClick(step.id)}
            className={cn(
              'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors',
              isActive
                ? 'border-primary bg-primary/10 text-foreground'
                : isDone
                  ? 'border-emerald-500/30 bg-emerald-500/5 text-foreground hover:bg-muted/40'
                  : 'border-border bg-card/50 text-muted-foreground hover:bg-muted/40',
            )}
          >
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                isActive
                  ? 'border-primary bg-primary text-primary-foreground'
                  : isDone
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'border-border text-muted-foreground',
              )}
            >
              {isDone ? <Check className="h-3.5 w-3.5" /> : step.id}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">{step.label}</div>
              <div className="truncate text-[10px] text-muted-foreground">
                {step.description}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
