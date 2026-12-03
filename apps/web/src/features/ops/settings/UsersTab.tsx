import {
  CreateUserRequestSchema,
  type UserProfile,
} from '@adpilot/shared';
import { UserPlus } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { useAuth } from '@/core/auth';
import {
  DataTable,
  ErrorState,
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
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import {
  useCreateUserMutation,
  useUpdateUserMutation,
  useUsersList,
} from './queries';

export function UsersTab(): React.ReactElement {
  const { state } = useAuth();
  const currentUserId =
    state.status === 'authenticated' ? state.me?.user?.id : undefined;

  const usersQuery = useUsersList();
  const createMutation = useCreateUserMutation();
  const updateMutation = useUpdateUserMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const users = usersQuery.data?.data ?? [];

  const handleToggleActive = useCallback(
    async (user: UserProfile) => {
      setTogglingId(user.id);
      try {
        await updateMutation.mutateAsync({
          id: user.id,
          body: { isActive: !user.isActive },
        });
        toast.success(
          `${user.name} is now ${!user.isActive ? 'active' : 'disabled'}.`,
        );
      } catch (err) {
        toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Failed to update user.');
      } finally {
        setTogglingId(null);
      }
    },
    [updateMutation],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = CreateUserRequestSchema.safeParse({
      name,
      email,
      password,
      role: 'ADMIN',
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid user input.');
      return;
    }

    try {
      await createMutation.mutateAsync(parsed.data);
      toast.success(`Created admin user ${parsed.data.email}.`);
      setDialogOpen(false);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      const msg = isApiError(err) ? `${err.message} (${err.code})` : 'Failed to create user.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  const columns = useMemo<DataTableColumn<UserProfile>[]>(
    () => [
      {
        id: 'name',
        header: 'Admin',
        cell: ({ row }) => {
          const isSelf = row.original.id === currentUserId;
          return (
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <span>{row.original.name}</span>
                {isSelf && <Badge variant="info">You</Badge>}
              </div>
              <div className="text-xs text-muted-foreground">{row.original.email}</div>
            </div>
          );
        },
      },
      {
        id: 'role',
        header: 'Role',
        cell: ({ row }) => (
          <Badge variant="outline" className="font-mono text-[11px]">
            {row.original.role}
          </Badge>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.isActive ? 'ACTIVE' : 'REMOVED'}
            label={row.original.isActive ? 'Active' : 'Disabled'}
          />
        ),
      },
      {
        id: 'lastLoginAt',
        header: 'Last Login',
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {fmtDateTime(row.original.lastLoginAt)}
          </span>
        ),
      },
      {
        id: 'createdAt',
        header: 'Created',
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {fmtDateTime(row.original.createdAt)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: ({ row }) => {
          const isSelf = row.original.id === currentUserId;
          return (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSelf || togglingId === row.original.id}
              title={isSelf ? 'Cannot deactivate your own active account' : undefined}
              onClick={() => void handleToggleActive(row.original)}
            >
              {togglingId === row.original.id
                ? 'Saving…'
                : row.original.isActive
                  ? 'Deactivate'
                  : 'Activate'}
            </Button>
          );
        },
      },
    ],
    [currentUserId, togglingId, handleToggleActive],
  );

  return (
    <SectionCard
      title="Admin Users"
      description="Manage dashboard administrators with JWT login access."
      actions={
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setFormError(null);
            setDialogOpen(true);
          }}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Add Admin User
        </Button>
      }
    >
      {usersQuery.isError ? (
        <ErrorState error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={users}
          isLoading={usersQuery.isLoading}
          emptyTitle="No users found"
          emptyDescription="Add an administrator user to grant dashboard access."
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Admin User</DialogTitle>
            <DialogDescription>
              Create a new ADMIN account. Passwords require at least 12 characters with upper, lower, and numeric characters.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="user-name">Full Name</Label>
              <Input
                id="user-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-email">Email</Label>
              <Input
                id="user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@company.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-password">Password</Label>
              <Input
                id="user-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 12 characters"
                required
              />
            </div>
            {formError && <p className="text-xs text-rose-500">{formError}</p>}
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating…' : 'Create User'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
