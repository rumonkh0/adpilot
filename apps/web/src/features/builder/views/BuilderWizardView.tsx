import type { DraftKind, Platform } from '@adpilot/shared';
import { AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { isApiError, useAdAccounts } from '@/core/api';
import { EmptyState, ErrorState } from '@/shared/patterns';
import { Button, Skeleton } from '@/shared/ui';
import { WizardStepper, type WizardStepMeta } from '../components/WizardStepper';
import { StepAdsPreview } from '../components/steps/StepAdsPreview';
import { StepBudgetSchedule } from '../components/steps/StepBudgetSchedule';
import { StepFoundation } from '../components/steps/StepFoundation';
import { StepReviewSave } from '../components/steps/StepReviewSave';
import { StepTargetingDiscovery } from '../components/steps/StepTargetingDiscovery';
import {
  createInitialBuilderState,
  hydrateBuilderStateFromDraft,
  serializeBuilderStateToPayload,
  type BuilderState,
} from '../model';
import { useBuilderDraft, useCreateDraftMutation, useUpdateDraftMutation } from '../queries';
import { validateBuilderState } from '../validation';

const STEPS: WizardStepMeta[] = [
  { id: 1, label: 'Foundation', description: 'Account & naming' },
  { id: 2, label: 'Budget', description: 'Limits & bidding' },
  { id: 3, label: 'Targeting', description: 'Audience & keywords' },
  { id: 4, label: 'Creatives', description: 'Ads & live preview' },
  { id: 5, label: 'Review', description: 'Save draft' },
];

export function BuilderWizardView({ draftId, copyFrom }: { draftId?: string; copyFrom?: string }): React.ReactElement {
  const isEditing = Boolean(draftId);
  const sourceId = draftId ?? copyFrom;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const accountsQuery = useAdAccounts();
  const draftQuery = useBuilderDraft(sourceId);
  const createDraft = useCreateDraftMutation();
  const updateDraft = useUpdateDraftMutation(draftId ?? '');

  const [step, setStep] = useState(1);
  const [state, setState] = useState<BuilderState | null>(null);

  const accounts = accountsQuery.data ?? [];

  useEffect(() => {
    if (state !== null || accounts.length === 0) return;

    if (sourceId) {
      if (!draftQuery.data) return;
      const matchedAccount = accounts.find((a) => a.id === draftQuery.data.accountId);
      setState(
        hydrateBuilderStateFromDraft(
          draftQuery.data,
          matchedAccount?.currency ?? 'USD',
        ),
      );
      return;
    }

    const reqPlatform = searchParams.get('platform') as Platform | null;
    const reqKind = (searchParams.get('kind') as DraftKind | null) ?? 'CAMPAIGN';
    const initialAccount =
      (reqPlatform ? accounts.find((a) => a.platform === reqPlatform) : undefined) ??
      accounts[0]!;
    setState(
      createInitialBuilderState({
        accountId: initialAccount.id,
        platform: initialAccount.platform,
        currency: initialAccount.currency,
        kind: reqKind,
      }),
    );
  }, [accounts, draftQuery.data, searchParams, sourceId, state]);

  const validation = useMemo(
    () =>
      state
        ? validateBuilderState(state)
        : {
            errors: [],
            warnings: [],
            valid: false,
            byStep: { 1: [], 2: [], 3: [], 4: [] },
          },
    [state],
  );

  if (accountsQuery.isLoading || (sourceId && draftQuery.isLoading) || state === null) {
    if (accountsQuery.isError) {
      return <ErrorState error={accountsQuery.error} onRetry={() => void accountsQuery.refetch()} />;
    }
    if (sourceId && draftQuery.isError) {
      return <ErrorState error={draftQuery.error} onRetry={() => void draftQuery.refetch()} />;
    }
    if (!accountsQuery.isLoading && accounts.length === 0) {
      return (
        <EmptyState
          title="No ad accounts available"
          description="Connect or sync an ad account before drafting a campaign."
        />
      );
    }
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  const errorCounts: Record<number, number> = {
    1: validation.byStep[1].filter((i) => i.severity === 'error').length,
    2: validation.byStep[2].filter((i) => i.severity === 'error').length,
    3: validation.byStep[3].filter((i) => i.severity === 'error').length,
    4: validation.byStep[4].filter((i) => i.severity === 'error').length,
  };

  const currentStepIssues =
    step >= 1 && step <= 4
      ? validation.byStep[step as 1 | 2 | 3 | 4].filter((i) => i.severity === 'error')
      : [];

  const handleNext = () => {
    if (currentStepIssues.length > 0) {
      toast.error(currentStepIssues[0]?.message ?? 'Fix step validation errors before continuing.');
      return;
    }
    setStep((s) => Math.min(5, s + 1));
  };

  const handleSave = async () => {
    if (!validation.valid) {
      const firstErr = validation.errors[0];
      if (firstErr) {
        toast.error(firstErr.message);
        setStep(firstErr.step);
      }
      return;
    }
    const payload = serializeBuilderStateToPayload(state);
    try {
      if (isEditing && draftId && draftQuery.data) {
        const updated = await updateDraft.mutateAsync({
          version: draftQuery.data.version,
          payload,
        });
        toast.success('Draft updated and reset to DRAFT for re-validation.');
        navigate(`/approvals/drafts/${updated.id}`);
      } else {
        const created = await createDraft.mutateAsync({
          accountId: state.accountId,
          kind: state.kind,
          payload,
        });
        toast.success('Draft saved. Ready for validation & approval.');
        navigate(`/approvals/drafts/${created.id}`);
      }
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Failed to save draft.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <Link
            to="/builder"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Ad Builder</span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">
            {isEditing ? 'Edit Draft' : copyFrom ? 'Edit as New Draft' : 'New Ad Draft Wizard'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {copyFrom
              ? 'Saving creates a fresh draft for validation and approval. Review any paused objects created by the previous publish attempt before publishing this copy.'
              : 'Configure ad groups, targeting, and creatives before validation and approval.'}
          </p>
          {copyFrom && (
            <Link className="text-sm text-primary hover:underline" to={`/approvals/drafts/${copyFrom}`}>
              View original failed draft
            </Link>
          )}
        </div>
      </div>

      <WizardStepper
        steps={STEPS}
        currentStep={step}
        errorCounts={errorCounts}
        onStepClick={setStep}
      />

      {step === 1 && (
        <StepFoundation
          state={state}
          accounts={accounts}
          isEditing={Boolean(sourceId)}
          onChange={setState}
        />
      )}
      {step === 2 && <StepBudgetSchedule state={state} onChange={setState} />}
      {step === 3 && <StepTargetingDiscovery state={state} onChange={setState} />}
      {step === 4 && <StepAdsPreview state={state} onChange={setState} />}
      {step === 5 && (
        <StepReviewSave
          state={state}
          validation={validation}
          isEditing={isEditing}
          isSaving={createDraft.isPending || updateDraft.isPending}
          onJumpToStep={setStep}
          onSave={() => void handleSave()}
        />
      )}

      {currentStepIssues.length > 0 && (
        <div className="rounded-md border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-500">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Step {step} Validation ({currentStepIssues.length})</span>
          </div>
          <ul className="list-disc space-y-0.5 pl-5 text-foreground">
            {currentStepIssues.map((issue, idx) => (
              <li key={`${issue.code}-${idx}`}>{issue.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={step === 1}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Previous
        </Button>

        {step < 5 ? (
          <Button type="button" size="sm" onClick={handleNext}>
            Next Step
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={createDraft.isPending || updateDraft.isPending || !validation.valid}
            onClick={() => void handleSave()}
          >
            {createDraft.isPending || updateDraft.isPending
              ? 'Saving Draft…'
              : 'Save Draft & Continue to Approval'}
          </Button>
        )}
      </div>
    </div>
  );
}
