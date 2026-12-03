import { ArrowRight } from 'lucide-react';
import React from 'react';
import { cn } from '@/shared/utils/cn';

export interface DiffRow {
  label: string;
  before: string;
  after: string;
}

export function DiffView({
  rows,
  beforeJson,
  afterJson,
  className,
}: {
  rows?: DiffRow[];
  beforeJson?: unknown;
  afterJson?: unknown;
  className?: string;
}): React.ReactElement | null {
  if (rows && rows.length > 0) {
    return (
      <div
        className={cn(
          'divide-y divide-border rounded-md border border-border bg-muted/20 text-xs',
          className,
        )}
      >
        {rows.map((row) => {
          const changed = row.before !== row.after;
          return (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 px-3 py-2"
            >
              <span className="font-medium text-muted-foreground">{row.label}</span>
              <div className="flex items-center gap-2 tabular-nums">
                <span className="text-muted-foreground">{row.before}</span>
                <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span
                  className={cn(
                    'font-semibold',
                    changed ? 'text-primary' : 'text-foreground',
                  )}
                >
                  {row.after}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (beforeJson !== undefined || afterJson !== undefined) {
    return (
      <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', className)}>
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Before
          </div>
          <pre className="max-h-56 overflow-auto rounded-md border border-border bg-muted/30 p-2.5 font-mono text-[11px] text-muted-foreground">
            {beforeJson !== null && beforeJson !== undefined
              ? JSON.stringify(beforeJson, null, 2)
              : 'null'}
          </pre>
        </div>
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            After
          </div>
          <pre className="max-h-56 overflow-auto rounded-md border border-border bg-muted/30 p-2.5 font-mono text-[11px] text-foreground">
            {afterJson !== null && afterJson !== undefined
              ? JSON.stringify(afterJson, null, 2)
              : 'null'}
          </pre>
        </div>
      </div>
    );
  }

  return null;
}
