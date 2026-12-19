import { LoginRequestSchema, type LoginRequest } from '@adpilot/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { isApiError } from '@/core/api';
import { useAuth } from '@/core/auth';
import { APP_ENV } from '@/core/config/env';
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

export function LoginPage(): React.ReactElement {
  usePageMeta({
    title: 'Sign in — AdPilot',
    robots: 'noindex, nofollow',
  });
  const { state, login, continueWithDemoToken } = useAuth();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(LoginRequestSchema),
  });

  const canUseDemoToken =
    (state.status === 'unauthenticated' || state.status === 'authenticated') &&
    (state.authStatus?.staticApiTokenEnabled ?? Boolean(APP_ENV.staticApiToken));

  useEffect(() => {
    if (state.status === 'authenticated') {
      navigate('/dashboard', { replace: true });
    }
  }, [state.status, navigate]);

  const onSubmit = async (values: LoginRequest) => {
    setErrorMsg(null);
    try {
      await login(values);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        isApiError(err) ? `${err.message} (${err.code})` : 'Sign in failed. Please try again.',
      );
    }
  };

  const handleDemoLogin = async () => {
    setErrorMsg(null);
    await continueWithDemoToken();
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                AP
              </div>
              <span className="text-base font-semibold">AdPilot</span>
            </div>
            <Badge variant="secondary">Admin Auth</Badge>
          </div>
          <CardTitle className="text-lg">Sign in to AdPilot</CardTitle>
          <CardDescription>
            Internal marketing control center for Google Ads &amp; Meta Ads.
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
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@globalbrand.com.bd"
                {...register('email')}
              />
              {errors.email && (
                <p className="text-xs text-rose-500">{errors.email.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                {...register('password')}
              />
              {errors.password && (
                <p className="text-xs text-rose-500">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          {canUseDemoToken && (
            <div className="border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => void handleDemoLogin()}
              >
                Continue with Demo Token
              </Button>
            </div>
          )}

          <div className="text-center text-xs text-muted-foreground">
            First time initializing?{' '}
            <Link to="/setup" className="text-primary hover:underline">
              Create initial admin
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
