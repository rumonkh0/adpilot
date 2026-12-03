import { Save } from 'lucide-react';
import React from 'react';
import { ProposalPayloadSummary } from '@/features/approvals';
import { PlatformBadge, SectionCard } from '@/shared/patterns';
import { Button } from '@/shared/ui';
import { serializeBuilderStateToPayload, type BuilderState } from '../../model';

export function StepReviewSave({
  state,
  isEditing,
  isSaving,
  onSave,
}: {
  state: BuilderState;
  isEditing: boolean;
  isSaving: boolean;
  onSave: () => void;
}): React.ReactElement {
  const payload = serializeBuilderStateToPayload(state);

  return (
    <SectionCard
      title="Step 5 · Review & Save Draft"
      description="Saves the draft in DRAFT state and opens the Validation & Approval pipeline"
      actions={
        <Button type="button" size="sm" disabled={isSaving} onClick={onSave}>
          <Save className="h-3.5 w-3.5" />
          {isSaving ? 'Saving Draft…' : isEditing ? 'Update Draft' : 'Save Draft'}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <PlatformBadge platform={state.platform} />
          <span>Kind: {state.kind}</span>
          <span>·</span>
          <span>Currency: {state.currency}</span>
        </div>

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
