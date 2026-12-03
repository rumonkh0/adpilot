import {
  CreateGuardrailPolicyRequestSchema,
  GuardrailScopeSchema,
  PlatformSchema,
  UpdateGuardrailPolicyRequestSchema,
  type AdAccountItem,
  type GuardrailPolicyItem,
  type GuardrailScopeType,
  type Platform,
} from '@adpilot/shared';
import { Pencil, Plus, ShieldCheck } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isApiError, useAdAccounts, useSystemHealth } from '@/core/api';
import {
  DataTable,
  ErrorState,
  MoneyCell,
  PlatformBadge,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/shared/ui';
import { fmtDateTime, microsToDecimalInput } from '@/shared/utils/format';
import { MoneyInput, tryDecimalToMicrosString } from '@/shared/writes';
import {
  useCreateGuardrailMutation,
  useGuardrailsList,
  useUpdateGuardrailMutation,
} from './queries';

const SCOPES = GuardrailScopeSchema.options;
const PLATFORMS = PlatformSchema.options;

export function GuardrailsTab(): React.ReactElement {
  const healthQuery = useSystemHealth();
  const isLiveMode = healthQuery.data?.mode === 'live';

  const guardrailsQuery = useGuardrailsList();
  const accountsQuery = useAdAccounts();
  const createMutation = useCreateGuardrailMutation();
  const updateMutation = useUpdateGuardrailMutation();

  const policies = guardrailsQuery.data?.data ?? [];
  const accounts = useMemo(
    () => accountsQuery.data ?? [],
    [accountsQuery.data],
  );
  const accountsById = useMemo(() => {
    const map = new Map<string, AdAccountItem>();
    for (const acc of accounts) {
      map.set(acc.id, acc);
    }
    return map;
  }, [accounts]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<GuardrailPolicyItem | null>(null);

  const [scope, setScope] = useState<GuardrailScopeType>('PLATFORM');
  const [platform, setPlatform] = useState<Platform>('GOOGLE');
  const [accountId, setAccountId] = useState<string>('');
  const [currency, setCurrency] = useState('USD');
  const [dailyBudgetInput, setDailyBudgetInput] = useState('100.00');
  const [lifetimeBudgetInput, setLifetimeBudgetInput] = useState('');
  const [maxChangePctInput, setMaxChangePctInput] = useState('20');
  const [requireApproval, setRequireApproval] = useState(true);
  const [requireActivateConfirm, setRequireActivateConfirm] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setEditingPolicy(null);
    setScope('PLATFORM');
    setPlatform('GOOGLE');
    setAccountId(accounts[0]?.id ?? '');
    setCurrency(accounts[0]?.currency ?? 'USD');
    setDailyBudgetInput('100.00');
    setLifetimeBudgetInput('');
    setMaxChangePctInput('20');
    setRequireApproval(true);
    setRequireActivateConfirm(true);
    setEnabled(true);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = useCallback((policy: GuardrailPolicyItem) => {
    setEditingPolicy(policy);
    setScope(policy.scope);
    setPlatform(policy.platform ?? 'GOOGLE');
    setAccountId(policy.accountId ?? '');
    setCurrency(policy.currency);
    setDailyBudgetInput(microsToDecimalInput(policy.maxDailyBudgetMicros));
    setLifetimeBudgetInput(
      policy.maxLifetimeBudgetMicros
        ? microsToDecimalInput(policy.maxLifetimeBudgetMicros)
        : '',
    );
    setMaxChangePctInput(String(policy.maxChangePct));
    setRequireApproval(policy.requireApproval);
    setRequireActivateConfirm(policy.requireActivateConfirm);
    setEnabled(policy.enabled);
    setFormError(null);
    setDialogOpen(true);
  }, []);

  const handleAccountChange = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    const matched = accountsById.get(nextAccountId);
    if (matched) {
      setPlatform(matched.platform);
      setCurrency(matched.currency);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (isLiveMode && !enabled) {
      setFormError('Disabling a guardrail policy is forbidden in LIVE mode.');
      return;
    }

    const dailyMicros = tryDecimalToMicrosString(dailyBudgetInput);
    if (!dailyMicros) {
      setFormError('Enter a valid positive daily budget cap (up to 6 decimal places).');
      return;
    }

    let lifetimeMicros: string | null = null;
    if (lifetimeBudgetInput.trim()) {
      const parsedLifetime = tryDecimalToMicrosString(lifetimeBudgetInput);
      if (!parsedLifetime) {
        setFormError('Enter a valid lifetime budget cap or leave blank.');
        return;
      }
      lifetimeMicros = parsedLifetime;
    }

    const parsedPct = Number.parseInt(maxChangePctInput, 10);
    if (!Number.isFinite(parsedPct)) {
      setFormError('Max change % must be an integer between 1 and 500.');
      return;
    }

    const normalizedCurrency = currency.trim().toUpperCase();

    if (editingPolicy) {
      const parsed = UpdateGuardrailPolicyRequestSchema.safeParse({
        currency: normalizedCurrency,
        maxDailyBudgetMicros: dailyMicros,
        maxLifetimeBudgetMicros: lifetimeMicros,
        maxChangePct: parsedPct,
        requireApproval,
        requireActivateConfirm,
        enabled,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? 'Invalid guardrail update.');
        return;
      }

      try {
        await updateMutation.mutateAsync({
          id: editingPolicy.id,
          body: parsed.data,
        });
        toast.success(`Updated ${editingPolicy.scope} guardrail policy.`);
        setDialogOpen(false);
      } catch (err) {
        const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to update policy.';
        setFormError(msg);
        toast.error(msg);
      }
      return;
    }

    const selectedAccount = scope === 'ACCOUNT' ? accountsById.get(accountId) : undefined;
    if (scope === 'ACCOUNT' && !selectedAccount) {
      setFormError('Select an ad account for ACCOUNT-scoped guardrail.');
      return;
    }

    const parsedCreate = CreateGuardrailPolicyRequestSchema.safeParse({
      scope,
      platform:
        scope === 'PLATFORM'
          ? platform
          : scope === 'ACCOUNT'
            ? (selectedAccount?.platform ?? null)
            : null,
      accountId: scope === 'ACCOUNT' ? accountId : null,
      currency: normalizedCurrency,
      maxDailyBudgetMicros: dailyMicros,
      maxLifetimeBudgetMicros: lifetimeMicros,
      maxChangePct: parsedPct,
      requireApproval,
      requireActivateConfirm,
      enabled,
    });
    if (!parsedCreate.success) {
      setFormError(parsedCreate.error.issues[0]?.message ?? 'Invalid guardrail policy.');
      return;
    }

    try {
      await createMutation.mutateAsync(parsedCreate.data);
      toast.success(`Created ${parsedCreate.data.scope} guardrail policy.`);
      setDialogOpen(false);
    } catch (err) {
      const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to create policy.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  const columns = useMemo<DataTableColumn<GuardrailPolicyItem>[]>(
    () => [
      {
        id: 'scope',
        header: 'Scope & Target',
        cell: ({ row }) => {
          const item = row.original;
          const acct = item.accountId ? accountsById.get(item.accountId) : undefined;
          return (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="font-mono text-[11px]">
                  {item.scope}
                </Badge>
                {item.platform && <PlatformBadge platform={item.platform} />}
              </div>
              {item.accountId && (
                <div className="text-xs text-muted-foreground">
                  {acct?.name ?? item.accountId}
                </div>
              )}
              {item.scope === 'GLOBAL' && (
                <div className="text-xs text-muted-foreground">All accounts fallback</div>
              )}
            </div>
          );
        },
      },
      {
        id: 'maxDailyBudgetMicros',
        header: 'Daily Cap',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.maxDailyBudgetMicros}
            currency={row.original.currency}
          />
        ),
      },
      {
        id: 'maxLifetimeBudgetMicros',
        header: 'Lifetime Cap',
        align: 'right',
        cell: ({ row }) =>
          row.original.maxLifetimeBudgetMicros ? (
            <MoneyCell
              micros={row.original.maxLifetimeBudgetMicros}
              currency={row.original.currency}
            />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
      {
        id: 'maxChangePct',
        header: 'Max Delta',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">
            ±{row.original.maxChangePct}%
          </span>
        ),
      },
      {
        id: 'flags',
        header: 'Controls',
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={row.original.requireApproval ? 'info' : 'secondary'}>
              {row.original.requireApproval ? 'Approval Required' : 'Direct Execution'}
            </Badge>
            {row.original.requireActivateConfirm && (
              <Badge variant="warning">Activate Confirm</Badge>
            )}
          </div>
        ),
      },
      {
        id: 'enabled',
        header: 'Status',
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.enabled ? 'ACTIVE' : 'PAUSED'}
            label={row.original.enabled ? 'Enabled' : 'Disabled'}
          />
        ),
      },
      {
        id: 'updatedAt',
        header: 'Updated',
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {fmtDateTime(row.original.updatedAt)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: ({ row }) => (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row.original);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        ),
      },
    ],
    [accountsById, openEdit],
  );

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <SectionCard
      title="Safety Guardrail Policies"
      description="Precedence applies most-specific policy: ACCOUNT → PLATFORM → GLOBAL. Every change is written to the audit log."
      actions={
        <Button type="button" size="sm" onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" />
          New Policy
        </Button>
      }
    >
      {isLiveMode && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            <strong>LIVE mode active:</strong> Disabling guardrail policies is blocked by the API.
          </span>
        </div>
      )}

      {guardrailsQuery.isError ? (
        <ErrorState
          error={guardrailsQuery.error}
          onRetry={() => void guardrailsQuery.refetch()}
        />
      ) : (
        <DataTable
          columns={columns}
          data={policies}
          isLoading={guardrailsQuery.isLoading}
          onRowClick={openEdit}
          emptyTitle="No guardrail policies configured"
          emptyDescription="Create a GLOBAL, PLATFORM, or ACCOUNT guardrail policy to enforce budget caps."
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingPolicy
                ? `Edit ${editingPolicy.scope} Guardrail Policy`
                : 'Create Guardrail Policy'}
            </DialogTitle>
            <DialogDescription>
              Configure daily/lifetime spend caps, max delta %, and approval gates.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!editingPolicy && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="gr-scope">Scope</Label>
                  <Select
                    value={scope}
                    onValueChange={(v) => setScope(v as GuardrailScopeType)}
                  >
                    <SelectTrigger id="gr-scope">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SCOPES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {scope === 'PLATFORM' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="gr-platform">Platform</Label>
                    <Select
                      value={platform}
                      onValueChange={(v) => setPlatform(v as Platform)}
                    >
                      <SelectTrigger id="gr-platform">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLATFORMS.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {scope === 'ACCOUNT' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="gr-account">Ad Account</Label>
                    <Select value={accountId} onValueChange={handleAccountChange}>
                      <SelectTrigger id="gr-account">
                        <SelectValue placeholder="Choose account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((acct) => (
                          <SelectItem key={acct.id} value={acct.id}>
                            {acct.name} ({acct.platform})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="gr-currency">Currency</Label>
                <Input
                  id="gr-currency"
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gr-pct">Max Single Change (%)</Label>
                <Input
                  id="gr-pct"
                  type="number"
                  min={1}
                  max={500}
                  value={maxChangePctInput}
                  onChange={(e) => setMaxChangePctInput(e.target.value)}
                  className="font-mono tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="gr-daily">Max Daily Budget</Label>
                <MoneyInput
                  id="gr-daily"
                  currency={currency || 'USD'}
                  value={dailyBudgetInput}
                  onChange={setDailyBudgetInput}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gr-lifetime">Max Lifetime Budget (optional)</Label>
                <MoneyInput
                  id="gr-lifetime"
                  currency={currency || 'USD'}
                  value={lifetimeBudgetInput}
                  onChange={setLifetimeBudgetInput}
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-md border border-border bg-muted/20 p-3">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-foreground">Require Approval</div>
                  <div className="text-[11px] text-muted-foreground">
                    Queue sensitive writes and draft launches for approval before live execution.
                  </div>
                </div>
                <Switch checked={requireApproval} onCheckedChange={setRequireApproval} />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-foreground">
                    Require Activation Confirmation
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Enforce explicit confirmation banner and type-to-confirm before launching ACTIVE campaigns.
                  </div>
                </div>
                <Switch
                  checked={requireActivateConfirm}
                  onCheckedChange={setRequireActivateConfirm}
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-foreground">Policy Enabled</div>
                  <div className="text-[11px] text-muted-foreground">
                    {isLiveMode
                      ? 'Cannot be disabled while runtime mode is LIVE.'
                      : 'Toggle whether this policy participates in guardrail checks.'}
                  </div>
                </div>
                <Switch
                  checked={enabled}
                  disabled={isLiveMode && Boolean(editingPolicy?.enabled)}
                  onCheckedChange={setEnabled}
                />
              </label>
            </div>

            {formError && <p className="text-xs text-rose-500">{formError}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving…' : editingPolicy ? 'Save Policy' : 'Create Policy'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
