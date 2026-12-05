import { Copy, Plus, Trash2 } from 'lucide-react';
import React from 'react';
import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';

export function GroupTabsBar({
  entityLabel,
  items,
  activeIndex,
  onSelect,
  onAdd,
  onDuplicate,
  onRemove,
  canModify = true,
}: {
  entityLabel: string;
  items: Array<{ id: string; label: string; badge?: string }>;
  activeIndex: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onDuplicate?: (index: number) => void;
  onRemove: (index: number) => void;
  canModify?: boolean;
}): React.ReactElement {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item, idx) => {
          const active = idx === activeIndex;
          return (
            <div key={item.id} className="inline-flex items-center">
              <button
                type="button"
                onClick={() => onSelect(idx)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground',
                )}
              >
                <span className="font-mono text-[10px] opacity-70">#{idx + 1}</span>
                <span className="max-w-[160px] truncate">{item.label || `${entityLabel} ${idx + 1}`}</span>
                {item.badge && (
                  <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">
                    {item.badge}
                  </span>
                )}
              </button>
              {canModify && items.length > 1 && active && (
                <button
                  type="button"
                  onClick={() => onRemove(idx)}
                  className="ml-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-rose-500"
                  aria-label={`Remove ${entityLabel} ${idx + 1}`}
                  title={`Remove ${entityLabel}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {canModify && (
        <div className="flex items-center gap-1.5">
          {onDuplicate && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onDuplicate(activeIndex)}
            >
              <Copy className="h-3.5 w-3.5" />
              Duplicate
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={onAdd}
          >
            <Plus className="h-3.5 w-3.5" />
            Add {entityLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
