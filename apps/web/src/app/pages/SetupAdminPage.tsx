import { SetupAdminRequestSchema, type SetupAdminRequest } from '@adpilot/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { isApiError } from '@/core/api';
import { useAuth } from '@/core/auth';
import { usePageMeta } from '../usePageMeta';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@/shared/ui';

export function SetupAdminPage(): React.ReactElement {
  usePageMeta({
    title: 'Initial Setup — AdPilot',
    robots: 'noindex, nofollow',
  });
  const { setupAdmin } = useAuth();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetupAdminRequest>({
    resolver: zodResolver(SetupAdminRequestSchema),
  });

  const onSubmit = async (values: SetupAdminRequest) => {
    setErrorMsg(null);
    try {
      await setupAdmin(values);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        isApiError(err) ? `${err.message} (${err.code})` : 'Admin setup failed.',
      );
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-base font-semibold">AdPilot</span>
            <Badge variant="info">Initial Setup</Badge>
          </div>
          <CardTitle className="text-lg">Create Admin Account</CardTitle>
          <CardDescription>
            Bootstrap the primary ADMIN account for your AdPilot workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMsg && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="name">Full Name</Label>
              <Input id="name" placeholder="Marketing Lead" {...register('name')} />
              {errors.name && <p className="text-xs text-rose-500">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Work Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@globalbrand.com.bd"
                {...register('email')}
              />
              {errors.email && <p className="text-xs text-rose-500">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password (12+ chars, upper/lower/digit)</Label>
              <Input id="password" type="password" {...register('password')} />
              {errors.password && (
                <p className="text-xs text-rose-500">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Creating admin…' : 'Create Admin & Enter'}
            </Button>
          </form>

          <div className="text-center text-xs text-muted-foreground">
            Already initialized?{' '}
            <Link to="/login" className="text-primary hover:underline">
              Back to sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
