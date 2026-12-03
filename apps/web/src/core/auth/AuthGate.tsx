import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';

export function AuthGate({ children }: { children: React.ReactNode }): React.ReactElement {
  const { state } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (state.status === 'needs_setup') {
      navigate('/setup', { replace: true });
    } else if (state.status === 'unauthenticated') {
      navigate('/login', { replace: true });
    }
  }, [state.status, navigate]);

  if (state.status !== 'authenticated') {
    return (
      <div className="flex min-h-screen bg-background">
        <div className="hidden w-60 border-r border-border bg-card/50 p-4 md:block">
          <div className="h-8 w-32 animate-pulse rounded-md bg-muted" />
          <div className="mt-8 space-y-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="h-8 animate-pulse rounded-md bg-muted/60" />
            ))}
          </div>
        </div>
        <div className="flex-1 space-y-6 p-6">
          <div className="h-12 animate-pulse rounded-lg bg-muted/60" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-28 animate-pulse rounded-lg bg-muted/50" />
            ))}
          </div>
          <div className="h-80 animate-pulse rounded-lg bg-muted/40" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
