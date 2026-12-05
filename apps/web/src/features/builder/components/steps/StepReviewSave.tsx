import { AlertCircle, AlertTriangle, CheckCircle2, Save } from 'lucide-react';
import React from 'react';
import { ProposalPayloadSummary } from '@/features/approvals';
import { PlatformBadge, SectionCard } from '@/shared/patterns';
import { Button } from '@/shared/ui';
import { serializeBuilderStateToPayload, type BuilderState } from '../../model';
import type { BuilderValidationReport } from '../../validation';

export function StepReviewSave({
  state,
  validation,
  isEditing,
  isSaving,
  onJumpToStep,
  onSave,
}: {
  state: BuilderState;
  validation: BuilderValidationReport;
  isEditing: boolean;
  isSaving: boolean;
  onJumpToStep: (step: number) => void;
  onSave: () => void;
}): React.ReactElement {
  const payload = serializeBuilderStateToPayload(state);
  const groupCount =
    state.platform === 'GOOGLE' ? state.googleAdGroups.length : state.metaAdSets.length;
  const adCount =
    state.platform === 'GOOGLE'
      ? state.googleAdGroups.reduce((acc, g) => acc + g.ads.length, 0)
      : state.metaAdSets.reduce((acc, s) => acc + s.ads.length, 0);

  return (
    <SectionCard
      title="Step 5 · Review & Save Draft"
      description="Verifies client-side native rules before saving in DRAFT state for Validation & Approval"
      actions={
        <Button
          type="button"
          size="sm"
          disabled={isSaving || !validation.valid}
          onClick={onSave}
        >
          <Save className="h-3.5 w-3.5" />
          {isSaving ? 'Saving Draft…' : isEditing ? 'Update Draft' : 'Save Draft'}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <PlatformBadge platform={state.platform} />
          <span>Kind: {state.kind}</span>
          <span>·</span>
          <span>Currency: {state.currency}</span>
          {state.kind === 'CAMPAIGN' && (
            <>
              <span>·</span>
              <span>
                {groupCount} {state.platform === 'GOOGLE' ? 'Ad Group(s)' : 'Ad Set(s)'} · {adCount}{' '}
                Ad(s)
              </span>
            </>
          )}
        </div>

        {validation.errors.length > 0 ? (
          <div className="space-y-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-rose-500">
              <AlertCircle className="h-4 w-4" />
              <span>
                {validation.errors.length} native validation issue
                {validation.errors.length === 1 ? '' : 's'} must be fixed before saving
              </span>
            </div>
            <ul className="space-y-1.5">
              {validation.errors.map((err, idx) => (
                <li
                  key={`${err.code}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-foreground"
                >
                  <span>
                    <strong className="font-mono text-[10px] text-rose-500">
                      [Step {err.step}]
                    </strong>{' '}
                    {err.message}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => onJumpToStep(err.step)}
                  >
                    Fix on Step {err.step}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-500">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>All native platform field checks passed. Ready to save and validate against API.</span>
          </div>
        )}

        {validation.warnings.length > 0 && (
          <div className="space-y-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-500">
              <AlertTriangle className="h-4 w-4" />
              <span>Recommendations ({validation.warnings.length})</span>
            </div>
            <ul className="space-y-1">
              {validation.warnings.map((w, idx) => (
                <li key={`${w.code}-${idx}`} className="flex items-center justify-between gap-2">
                  <span>{w.message}</span>
                  <button
                    type="button"
                    onClick={() => onJumpToStep(w.step)}
                    className="shrink-0 text-[11px] font-medium text-amber-500 underline"
                  >
                    Step {w.step}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ProposalPayloadSummary kind={state.kind} payload={payload} />

        <details className="rounded-md border border-border bg-muted/20 p-3 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
            Inspect Generated Payload JSON
          </summary>
          <pre className="mt-2 max-h-64 overflow-auto font-mono text-[11px] text-muted-foreground">
            {JSON.stringify(payload, null, 2)}
          </pre>
        </details>
      </div>
    </SectionCard>
  );
}
