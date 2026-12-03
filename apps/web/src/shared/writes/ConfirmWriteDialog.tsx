import type { GuardrailCheckItem } from '@adpilot/shared';
import { ShieldAlert } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
} from '@/shared/ui';
import { fmtMoney } from '@/shared/utils/format';
import { DiffView, type DiffRow } from './DiffView';
import { GuardrailChecklist } from './GuardrailChecklist';
import { TypeToConfirmInput } from './TypeToConfirmInput';

function renderGuardrailDetails(
  details: Record<string, unknown> | undefined,
  currency: string,
): React.ReactNode {
  if (!details) return null;
  const rule = typeof details['rule'] === 'string' ? details['rule'] : null;
  const limitMicros =
    typeof details['limitMicros'] === 'string' ? details['limitMicros'] : null;
  const actualMicros =
    typeof details['actualMicros'] === 'string' ? details['actualMicros'] : null;
  const limitPct = typeof details['limitPct'] === 'number' ? details['limitPct'] : null;
  const actualPct = typeof details['actualPct'] === 'number' ? details['actualPct'] : null;

  if (!rule && !limitMicros && limitPct === null) {
    return null;
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px]">
      {rule && (
        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-400">
          rule: {rule}
        </span>
      )}
      {limitMicros && actualMicros && (
        <span className="rounded bg-background/70 px-1.5 py-0.5 text-foreground">
          {fmtMoney(actualMicros, currency)} vs cap {fmtMoney(limitMicros, currency)}
        </span>
      )}
      {limitPct !== null && actualPct !== null && (
        <span className="rounded bg-background/70 px-1.5 py-0.5 text-foreground">
          {actualPct >= 0 ? '+' : ''}
          {actualPct}% vs max ±{limitPct}%
        </span>
      )}
    </div>
  );
}

export function ConfirmWriteDialog({
  open,
  onOpenChange,
  title,
  description,
  currency = 'USD',
  diffRows,
  guardrailChecks,
  requireReason = true,
  defaultReason = '',
  typeToConfirm,
  confirmLabel = 'Confirm & Apply',
  confirmVariant = 'default',
  submitDisabled = false,
  successToastMessage = 'Change applied and recorded to audit log.',
  children,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  currency?: string;
  diffRows?: DiffRow[];
  guardrailChecks?: GuardrailCheckItem[];
  requireReason?: boolean;
  defaultReason?: string;
  typeToConfirm?: { expected: string; label?: string };
  confirmLabel?: string;
  confirmVariant?: 'default' | 'destructive';
  submitDisabled?: boolean;
  successToastMessage?: string;
  children?: React.ReactNode;
  onConfirm: (reason: string) => Promise<void>;
}): React.ReactElement {
  const navigate = useNavigate();
  const [reason, setReason] = useState(defaultReason);
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);

  useEffect(() => {
    if (open) {
      setReason(defaultReason);
      setConfirmText('');
      setSubmitError(null);
    }
  }, [open, defaultReason]);

  const reasonValid = !requireReason || reason.trim().length > 0;
  const typeConfirmValid =
    !typeToConfirm || confirmText.trim() === typeToConfirm.expected.trim();
  const canSubmit = !submitting && !submitDisabled && reasonValid && typeConfirmValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      await onConfirm(reason.trim());
      onOpenChange(false);
      toast.success(successToastMessage, {
        action: {
          label: 'View Audit Log',
          onClick: () => navigate('/ops/audit'),
        },
      });
    } catch (err) {
      setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const apiErr = isApiError(submitError) ? submitError : null;
  const isGuardrailBlocked = apiErr?.code === 'GUARDRAIL_BLOCKED';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {children}

          {diffRows && diffRows.length > 0 && <DiffView rows={diffRows} />}

          {guardrailChecks && guardrailChecks.length > 0 && (
            <GuardrailChecklist checks={guardrailChecks} currency={currency} />
          )}

          {typeToConfirm && (
            <TypeToConfirmInput
              expectedText={typeToConfirm.expected}
              label={typeToConfirm.label}
              value={confirmText}
              onChange={setConfirmText}
            />
          )}

          <div className="space-y-1.5">
            <Label htmlFor="write-reason">
              Reason {requireReason ? '(required for audit log)' : '(optional)'}
            </Label>
            <textarea
              id="write-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this change is being applied…"
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {submitError !== null && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-rose-500">
                    <span>
                      {isGuardrailBlocked ? 'Blocked by Guardrail Policy' : 'Write Rejected'}
                    </span>
                    {apiErr && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px]">
                        {apiErr.code}
                      </span>
                    )}
                  </div>
                  <p className="text-foreground">
                    {apiErr?.message ??
                      (submitError instanceof Error
                        ? submitError.message
                        : 'Unexpected error while applying write.')}
                  </p>
                  {isGuardrailBlocked && renderGuardrailDetails(apiErr?.details, currency)}
                  {apiErr?.requestId && (
                    <p className="font-mono text-[10px] text-muted-foreground">
                      requestId: {apiErr.requestId}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={confirmVariant}
              size="sm"
              disabled={!canSubmit}
            >
              {submitting ? 'Applying…' : confirmLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
