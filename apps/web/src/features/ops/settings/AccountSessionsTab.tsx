import {
  ChangePasswordRequestSchema,
  type AuthSessionItem,
} from '@adpilot/shared';
import { KeyRound, Shield } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isApiError, useSystemHealth } from '@/core/api';
import {
  DataTable,
  ErrorState,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge, Button, Input, Label, Skeleton } from '@/shared/ui';
import { fmtDateTime, fmtInt } from '@/shared/utils/format';
import {
  useAuthMe,
  useAuthSessions,
  useChangePasswordMutation,
  useRevokeSessionMutation,
} from './queries';

export function AccountSessionsTab(): React.ReactElement {
  const healthQuery = useSystemHealth();
  const meQuery = useAuthMe();
  const sessionsQuery = useAuthSessions();
  const revokeMutation = useRevokeSessionMutation();
  const changePwdMutation = useChangePasswordMutation();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const me = meQuery.data;
  const sessions = sessionsQuery.data?.data ?? [];
  const isStaticToken = me?.authType === 'STATIC_API_TOKEN';

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);

    if (newPassword !== confirmNewPassword) {
      setPwdError('New password and confirmation do not match.');
      return;
    }

    const parsed = ChangePasswordRequestSchema.safeParse({
      currentPassword,
      newPassword,
    });
    if (!parsed.success) {
      setPwdError(parsed.error.issues[0]?.message ?? 'Invalid password input.');
      return;
    }

    try {
      const res = await changePwdMutation.mutateAsync(parsed.data);
      if (res.updated) {
        toast.success('Password updated. Active sessions have been refreshed.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      }
    } catch (err) {
      const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to change password.';
      setPwdError(msg);
      toast.error(msg);
    }
  };

  const handleRevoke = useCallback(
    async (session: AuthSessionItem) => {
      setRevokingId(session.id);
      try {
        await revokeMutation.mutateAsync(session.id);
        toast.success('Session revoked.');
      } catch (err) {
        toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Failed to revoke session.');
      } finally {
        setRevokingId(null);
      }
    },
    [revokeMutation],
  );

  const sessionColumns = useMemo<DataTableColumn<AuthSessionItem>[]>(
    () => [
      {
        id: 'session',
        header: 'Session',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-foreground">
              {row.original.id.slice(0, 8)}…
            </span>
            {row.original.isCurrent && <Badge variant="info">Current</Badge>}
          </div>
        ),
      },
      {
        id: 'client',
        header: 'Client & IP',
        cell: ({ row }) => (
          <div className="max-w-[260px] space-y-0.5 text-xs">
            <div className="truncate font-medium text-foreground">
              {row.original.userAgent ?? 'Unknown client'}
            </div>
            <div className="font-mono text-[11px] text-muted-foreground">
              {row.original.ipAddress ?? '—'}
            </div>
          </div>
        ),
      },
      {
        id: 'createdAt',
        header: 'Created',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDateTime(row.original.createdAt)}
          </span>
        ),
      },
      {
        id: 'lastUsedAt',
        header: 'Last Used',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDateTime(row.original.lastUsedAt)}
          </span>
        ),
      },
      {
        id: 'expiresAt',
        header: 'Expires',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDateTime(row.original.expiresAt)}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.revokedAt ? 'REMOVED' : 'ACTIVE'}
            label={row.original.revokedAt ? 'Revoked' : 'Active'}
          />
        ),
      },
      {
        id: 'action',
        header: '',
        align: 'right',
        cell: ({ row }) => {
          const disabled =
            row.original.isCurrent ||
            Boolean(row.original.revokedAt) ||
            revokingId === row.original.id;
          return (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              title={
                row.original.isCurrent
                  ? 'Use Sign out in the top menu to end your current session'
                  : undefined
              }
              onClick={() => void handleRevoke(row.original)}
            >
              {revokingId === row.original.id ? 'Revoking…' : 'Revoke'}
            </Button>
          );
        },
      },
    ],
    [revokingId, handleRevoke],
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Current Identity & Workspace"
          description="Live operator session metadata returned by GET /auth/me."
        >
          {meQuery.isError ? (
            <ErrorState error={meQuery.error} onRetry={() => void meQuery.refetch()} />
          ) : meQuery.isLoading || !me ? (
            <Skeleton className="h-36 w-full" />
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[11px] text-muted-foreground">Actor</dt>
                <dd className="font-medium text-foreground">{me.actor}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Auth Method</dt>
                <dd className="mt-0.5">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {me.authType}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Role</dt>
                <dd className="mt-0.5">
                  <Badge variant="info" className="font-mono text-[11px]">
                    {me.role}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Runtime Mode</dt>
                <dd className="mt-0.5">
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {healthQuery.data?.mode ?? 'UNKNOWN'}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Active Sessions</dt>
                <dd className="font-mono tabular-nums text-foreground">
                  {fmtInt(me.activeSessionsCount)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Last Login</dt>
                <dd className="text-foreground">
                  {fmtDateTime(me.user?.lastLoginAt ?? null)}
                </dd>
              </div>
            </dl>
          )}
        </SectionCard>

        <SectionCard
          title="Change Password"
          description="Rotate your account password (requires at least 12 characters with upper, lower, and digit)."
        >
          {isStaticToken ? (
            <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                You are authenticated via a static demo API token. Sign in with an admin JWT account to manage passwords.
              </span>
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="cur-pwd">Current Password</Label>
                <Input
                  id="cur-pwd"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="new-pwd">New Password</Label>
                  <Input
                    id="new-pwd"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="confirm-pwd">Confirm Password</Label>
                  <Input
                    id="confirm-pwd"
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              {pwdError && <p className="text-xs text-rose-500">{pwdError}</p>}
              <Button type="submit" size="sm" disabled={changePwdMutation.isPending}>
                <Shield className="h-3.5 w-3.5" />
                {changePwdMutation.isPending ? 'Updating…' : 'Update Password'}
              </Button>
            </form>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Active & Recent Sessions"
        description="Inspect and revoke active refresh sessions for your account."
      >
        {sessionsQuery.isError ? (
          <ErrorState
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
          />
        ) : (
          <DataTable
            columns={sessionColumns}
            data={sessions}
            isLoading={sessionsQuery.isLoading}
            emptyTitle="No recorded sessions"
            emptyDescription="JWT login sessions will appear here for auditing and remote revocation."
          />
        )}
      </SectionCard>
    </div>
  );
}
