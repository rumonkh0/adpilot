import React from 'react';
import { reportDevClientError } from '@/core/api/dev-error-reporter';
import { Button } from '@/shared/ui';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportDevClientError({
      source: 'ErrorBoundary',
      message: error.message || 'Unhandled React render error',
      details: info.componentStack,
      stack: error.stack,
    });
  }

  override render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-xs text-rose-500">
            RUNTIME ERROR
          </div>
          <h1 className="text-xl font-semibold">Something went wrong</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            {this.state.error.message || 'An unexpected UI error occurred.'}
          </p>
          <Button
            size="sm"
            onClick={() => this.setState({ error: null })}
            className="mt-2"
          >
            Try again
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
