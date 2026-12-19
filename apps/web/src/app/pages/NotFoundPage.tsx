import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/shared/ui';

export function NotFoundPage(): React.ReactElement {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="rounded-md border border-border bg-muted/50 px-2.5 py-1 font-mono text-xs text-muted-foreground">
        404 · NOT FOUND
      </div>
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        The requested workspace view or entity could not be located.
      </p>
      <Button asChild size="sm" className="mt-2">
        <Link to="/dashboard">Return to Overview</Link>
      </Button>
    </div>
  );
}
