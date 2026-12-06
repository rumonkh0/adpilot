import {
  CampaignsAnalyticsResponseSchema,
  type DraftStatus,
  type PublishDraftResponse,
} from '@adpilot/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Play,
  RefreshCw,
  Rocket,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { apiClient, isApiError } from '@/core/api';
import { CampaignStatusDialog } from '@/features/campaigns';
import {
  EmptyState,
  ErrorState,
  PlatformBadge,
  SectionCard,
  StatusBadge,
} from '@/shared/patterns';
import { Badge, Button, Skeleton } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import { fmtDateTime } from '@/shared/utils/format';
import { ConfirmWriteDialog, GuardrailChecklist } from '@/shared/writes';
import {
  DRAFT_PIPELINE_STEPS,
  extractTargetCampaignId,
  getPartialMetaCampaignId,
  isDraftTerminalError,
  parseStoredGuardrail,
  parseStoredValidation,
} from '../model';
import { ProposalPayloadSummary } from '../proposal-registry';
import {
  useApproveDraftMutation,
  useDraftDetail,
  usePublishDraftMutation,
  useRejectDraftMutation,
  useValidateDraftMutation,
} from '../queries';

const STEP_RANK: Record<DraftStatus, number> = {
  DRAFT: 0,
  VALIDATED: 1,
  PENDING_APPROVAL: 1,
  APPROVED: 2,
  PUBLISHING: 2,
  PUBLISHED: 3,
  ACTIVATED: 4,
  REJECTED: -1,
  FAILED: -1,
};

export function DraftDetailView({ draftId }: { draftId: string }): React.ReactElement {
  const draftQuery = useDraftDetail(draftId);
  const validateMutation = useValidateDraftMutation(draftId);
  const approveMutation = useApproveDraftMutation(draftId);
  const rejectMutation = useRejectDraftMutation(draftId);
  const publishMutation = usePublishDraftMutation(draftId);

  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [publishResult, setPublishResult] = useState<PublishDraftResponse | null>(null);
  const [versionConflict, setVersionConflict] = useState(false);

  const draft = draftQuery.data;

  // Read-only fallback lookup so a reloaded PUBLISHED CAMPAIGN draft still resolves its internal campaignId
  const externalCampaignLookup = useQuery({
    queryKey: ['approvals', 'campaign-lookup', draft?.platform, draft?.externalRef],
    enabled: Boolean(
      draft &&
        draft.status === 'PUBLISHED' &&
        draft.kind === 'CAMPAIGN' &&
        draft.externalRef &&
        !publishResult?.campaignId,
    ),
    queryFn: ({ signal }) =>
      apiClient.get(
        '/analytics/campaigns',
        CampaignsAnalyticsResponseSchema,
        { platform: draft?.platform, level: 'campaign', limit: 200 },
        signal,
      ),
  });

  const resolvedCampaignId = useMemo(() => {
    if (publishResult?.campaignId) return publishResult.campaignId;
    if (draft?.externalRef && externalCampaignLookup.data) {
      const match = externalCampaignLookup.data.data.find(
        (c) => c.externalId === draft.externalRef,
      );
      if (match) return match.id;
    }
    return draft ? extractTargetCampaignId(draft) : null;
  }, [publishResult, draft, externalCampaignLookup.data]);

  const handleVersionCheck = (err: unknown) => {
    if (isApiError(err) && err.code === 'VERSION_CONFLICT') {
      setVersionConflict(true);
    }
  };

  if (draftQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (draftQuery.isError) {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link to="/approvals">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Approvals
          </Link>
        </Button>
        <ErrorState
          error={draftQuery.error}
          onRetry={() => void draftQuery.refetch()}
          title="Unable to load draft"
        />
      </div>
    );
  }

  if (!draft) {
    return (
      <EmptyState
        title="Draft not found"
        description="The requested draft could not be located."
      />
    );
  }

  const storedValidation = parseStoredValidation(draft.validationResult);
  const storedGuardrail = parseStoredGuardrail(draft.guardrailResult);
  const validationErrors = validateMutation.data?.errors ?? storedValidation?.errors ?? [];
  const validationWarnings =
    validateMutation.data?.warnings ?? storedValidation?.warnings ?? [];
  const guardrailChecks =
    validateMutation.data?.guardrail.checks ?? storedGuardrail?.checks ?? [];

  const approvalNotRequired = guardrailChecks.some(
    (c) => c.rule === 'requireApproval' && c.note?.toLowerCase().includes('not required'),
  );
  const isModificationDraft =
    draft.kind === 'BUDGET_CHANGE' || draft.kind === 'STATUS_CHANGE';
  const isPublishableKind =
    draft.kind === 'CAMPAIGN' ||
    draft.kind === 'AD_GROUP' ||
    draft.kind === 'AD' ||
    isModificationDraft;
  const canValidate = draft.status === 'DRAFT' || draft.status === 'VALIDATED';
  const canApprove = draft.status === 'VALIDATED' || draft.status === 'PENDING_APPROVAL';
  const canReject =
    draft.status === 'DRAFT' ||
    draft.status === 'VALIDATED' ||
    draft.status === 'PENDING_APPROVAL';
  const canPublish =
    isPublishableKind &&
    (draft.status === 'APPROVED' || (draft.status === 'VALIDATED' && approvalNotRequired));

  const currentRank = STEP_RANK[draft.status];
  const terminalError = isDraftTerminalError(draft.status);
  const partialCampaignId = getPartialMetaCampaignId(draft);
  const targetCampaignId = extractTargetCampaignId(draft);
  const campaignDisplayName =
    typeof draft.payload['name'] === 'string' && draft.payload['name'].length > 0
      ? draft.payload['name']
      : `Campaign ${draft.externalRef ?? draft.id.slice(0, 8)}`;

  const handleRunValidate = async () => {
    setVersionConflict(false);
    try {
      const res = await validateMutation.mutateAsync();
      toast.success(
        res.valid
          ? 'Validation and guardrails passed.'
          : 'Validation finished with issues.',
      );
    } catch (err) {
      handleVersionCheck(err);
      toast.error(
        isApiError(err) ? `${err.message} (${err.code})` : 'Validation failed.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <Link
            to="/approvals"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Approvals Inbox</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              {draft.kind.replace(/_/g, ' ')} Draft
            </h1>
            <PlatformBadge platform={draft.platform} />
            {partialCampaignId
              ? <StatusBadge status="PARTIAL" label="Partial publish" />
              : <StatusBadge status={draft.status} />}
            <Badge variant="outline" className="font-mono text-[11px]">
              v{draft.version}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>Author: {draft.createdBy}</span>
            {draft.approvedBy && <span>Approved by: {draft.approvedBy}</span>}
            <span>Updated: {fmtDateTime(draft.updatedAt)}</span>
            {draft.externalRef && !partialCampaignId && (
              <span className="font-mono">externalRef: {draft.externalRef}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canValidate && isPublishableKind && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/builder/${draft.id}/edit`}>Edit in Builder</Link>
            </Button>
          )}
          {draft.status === 'FAILED' && isPublishableKind && !isModificationDraft && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/builder/new?copyFrom=${draft.id}`}>Edit as New Draft</Link>
            </Button>
          )}
          {canValidate && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={validateMutation.isPending}
              onClick={() => void handleRunValidate()}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {validateMutation.isPending ? 'Validating…' : 'Validate & Guardrails'}
            </Button>
          )}
          {canReject && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setRejectOpen(true)}
            >
              <XCircle className="h-3.5 w-3.5" />
              Reject
            </Button>
          )}
          {canApprove && (
            <Button type="button" size="sm" onClick={() => setApproveOpen(true)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve
            </Button>
          )}
          {canPublish && (
            <Button type="button" size="sm" onClick={() => setPublishOpen(true)}>
              <Rocket className="h-3.5 w-3.5" />
              {isModificationDraft ? 'Publish Changes' : 'Publish (PAUSED)'}
            </Button>
          )}
        </div>
      </div>

      {versionConflict && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span>
              <strong>Version Conflict (409):</strong> This draft was modified elsewhere. Reload
              the latest version before taking action.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setVersionConflict(false);
              void draftQuery.refetch();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Latest Draft
          </Button>
        </div>
      )}

      <SectionCard
        title="Safe Execution Pipeline"
        description="Every draft passes platform validation, spending guardrails, approval, and PAUSED-first publishing"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          {DRAFT_PIPELINE_STEPS.map((step, idx) => {
            const done = !terminalError && currentRank > idx;
            const active = !terminalError && currentRank === idx;
            return (
              <div
                key={step.status}
                className={cn(
                  'flex items-center gap-2 rounded-md border px-3 py-2 text-xs',
                  done
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                    : active
                      ? 'border-primary bg-primary/10 font-semibold text-primary'
                      : 'border-border bg-muted/20 text-muted-foreground',
                )}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[10px]">
                  {done ? <Check className="h-3 w-3" /> : idx + 1}
                </span>
                <span className="truncate">{step.label}</span>
              </div>
            );
          })}
        </div>

        {partialCampaignId ? (
          <div className="mt-4 space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs">
            <p className="font-semibold">Campaign created paused in Meta · {partialCampaignId}</p>
            <p>{draft.errorMessage?.replace(
              /^(?:Check the provider for partially created or updated resources before creating a replacement\. )?Meta created paused campaign \d+ before a child operation failed\. /,
              '',
            ) || 'A later publish step failed.'}</p>
            <p className="text-muted-foreground">
              Review the existing campaign and its ad sets and ads in Meta before publishing a replacement.
            </p>
          </div>
        ) : terminalError && (
          <div className="mt-4 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-500">
            <strong>{draft.status}:</strong>{' '}
            {draft.errorMessage ?? 'No additional error details recorded.'}
          </div>
        )}
      </SectionCard>

      {draft.status === 'PUBLISHED' && (
        <div className="flex flex-col justify-between gap-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 sm:flex-row sm:items-center">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-500">
              <CheckCircle2 className="h-4 w-4" />
              <span>Published to {draft.platform} in PAUSED state</span>
            </div>
            <p className="text-muted-foreground">
              External reference:{' '}
              <span className="font-mono text-foreground">{draft.externalRef ?? '—'}</span>
              {publishResult?.createdChildren && (
                <span>
                  {' '}
                  · Created {publishResult.createdChildren.adGroups} group(s),{' '}
                  {publishResult.createdChildren.ads} ad(s),{' '}
                  {publishResult.createdChildren.keywords} keyword(s)
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {resolvedCampaignId && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/campaigns/${resolvedCampaignId}`}>
                  View Campaign
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
            {draft.kind === 'CAMPAIGN' && resolvedCampaignId && (
              <Button type="button" size="sm" onClick={() => setActivateOpen(true)}>
                <Play className="h-3.5 w-3.5" />
                Activate Campaign
              </Button>
            )}
          </div>
        </div>
      )}

      {!isPublishableKind && (draft.status === 'VALIDATED' || draft.status === 'APPROVED') && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/30 bg-sky-500/5 px-4 py-3 text-xs">
          <span>
            <strong>{draft.kind.replace(/_/g, ' ')} Proposal:</strong> Apply this staged change
            directly on the target entity through the guarded control panel.
          </span>
          {targetCampaignId && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/campaigns/${targetCampaignId}`}>
                Open Target Campaign
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      )}

      <SectionCard title="Proposed Payload" description="Structured summary of drafted changes">
        <div className="space-y-4">
          <ProposalPayloadSummary kind={draft.kind} payload={draft.payload} />
          <details className="rounded-md border border-border bg-muted/20 p-3 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
              Inspect Raw JSON Payload
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(draft.payload, null, 2)}
            </pre>
          </details>
        </div>
      </SectionCard>

      <SectionCard
        title="Validation & Guardrail Report"
        description="Platform dry-run validation and spending policy verification"
      >
        {validationErrors.length === 0 &&
        validationWarnings.length === 0 &&
        guardrailChecks.length === 0 &&
        !validateMutation.isError ? (
          <EmptyState
            title="Not yet validated"
            description="Run Validate & Guardrails above to verify platform rules and spending limits."
          />
        ) : (
          <div className="space-y-4">
            {validateMutation.isError && (
              <ErrorState
                error={validateMutation.error}
                title="Validation blocked or failed"
              />
            )}

            {validationErrors.length > 0 && (
              <div className="space-y-2 rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-xs">
                <div className="font-semibold text-rose-500">Platform Validation Errors</div>
                <ul className="space-y-1">
                  {validationErrors.map((err, i) => (
                    <li key={i}>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {err.path}:
                      </span>{' '}
                      {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {validationWarnings.length > 0 && (
              <div className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                <div className="font-semibold text-amber-500">Warnings</div>
                <ul className="space-y-1">
                  {validationWarnings.map((w, i) => (
                    <li key={i}>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {w.path}:
                      </span>{' '}
                      {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {guardrailChecks.length > 0 && <GuardrailChecklist checks={guardrailChecks} />}
          </div>
        )}
      </SectionCard>

      <ConfirmWriteDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve Draft"
        description="Approving allows this draft to be published in PAUSED state."
        requireReason={false}
        diffRows={[
          { label: 'Draft', before: draft.kind, after: draft.kind },
          { label: 'Status', before: draft.status, after: 'APPROVED' },
        ]}
        confirmLabel="Approve Draft"
        successToastMessage="Draft approved and ready for publishing."
        onConfirm={async (note) => {
          try {
            await approveMutation.mutateAsync({
              version: draft.version,
              ...(note ? { note } : {}),
            });
          } catch (err) {
            handleVersionCheck(err);
            throw err;
          }
        }}
      />

      <ConfirmWriteDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject Draft"
        description="Provide a reason explaining why this draft is rejected."
        requireReason
        diffRows={[{ label: 'Status', before: draft.status, after: 'REJECTED' }]}
        confirmLabel="Reject Draft"
        confirmVariant="destructive"
        successToastMessage="Draft marked as REJECTED."
        onConfirm={async (reason) => {
          try {
            await rejectMutation.mutateAsync({ version: draft.version, reason });
          } catch (err) {
            handleVersionCheck(err);
            throw err;
          }
        }}
      />

      <ConfirmWriteDialog
        open={publishOpen && canPublish}
        onOpenChange={setPublishOpen}
        title={isModificationDraft ? 'Publish Campaign Changes' : 'Publish Draft (PAUSED)'}
        description={
          isModificationDraft
            ? 'Applies the validated budget, status, or negative keyword change to the platform via GuardedWriteExecutor.'
            : 'Creates the campaign/entity on the ad platform in PAUSED state. No spend occurs until explicitly activated.'
        }
        requireReason={false}
        diffRows={
          isModificationDraft
            ? [
                { label: 'Draft Status', before: draft.status, after: 'PUBLISHED' },
                { label: 'Write Kind', before: 'Pending', after: draft.kind },
              ]
            : [
                { label: 'Draft Status', before: draft.status, after: 'PUBLISHED' },
                { label: 'Platform Status', before: 'Not on platform', after: 'PAUSED' },
              ]
        }
        confirmLabel={isModificationDraft ? 'Publish Changes' : 'Publish PAUSED'}
        successToastMessage={
          isModificationDraft
            ? 'Changes published to platform successfully.'
            : 'Published to platform in PAUSED state.'
        }
        onConfirm={async () => {
          try {
            const res = await publishMutation.mutateAsync({ version: draft.version });
            setPublishResult(res);
          } catch (err) {
            handleVersionCheck(err);
            throw err;
          }
        }}
      />

      {resolvedCampaignId && (
        <CampaignStatusDialog
          open={activateOpen}
          onOpenChange={setActivateOpen}
          entityType="CAMPAIGN"
          entityId={resolvedCampaignId}
          entityName={campaignDisplayName}
          currentStatus="PAUSED"
          targetStatus="ACTIVE"
        />
      )}
    </div>
  );
}
