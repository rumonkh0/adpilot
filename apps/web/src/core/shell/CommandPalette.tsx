import { Command } from 'cmdk';
import { ArrowRight, Moon, RotateCcw, Sun } from 'lucide-react';
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { NAVIGATION_GROUPS } from '@/core/config/navigation';
import { useTheme } from '@/core/theme';
import { useGlobalFilters } from '@/core/workspace';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui';

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const { filters, setFilters, resetFilters } = useGlobalFilters();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const runAction = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Command Palette</DialogTitle>
        <Command className="bg-popover text-popover-foreground">
          <div className="border-b border-border px-3">
            <Command.Input
              placeholder="Jump to view or run workspace action…"
              className="flex h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
              No matching commands.
            </Command.Empty>

            {NAVIGATION_GROUPS.map((group) => (
              <Command.Group
                key={group.id}
                heading={group.label}
                className="px-1 py-1 text-[11px] font-semibold text-muted-foreground"
              >
                {group.items.map((item) => (
                  <Command.Item
                    key={item.id}
                    value={`${item.label} ${item.description ?? ''}`}
                    onSelect={() => runAction(() => navigate(item.href))}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
                  >
                    <span>{item.label}</span>
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      {item.phase === 2 && <span>Phase 2</span>}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            ))}

            <Command.Group
              heading="Workspace Actions"
              className="px-1 py-1 text-[11px] font-semibold text-muted-foreground"
            >
              <Command.Item
                value="Toggle dark light theme"
                onSelect={() =>
                  runAction(() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'))
                }
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
              >
                <span className="flex items-center gap-2">
                  {resolvedTheme === 'dark' ? (
                    <Sun className="h-3.5 w-3.5" />
                  ) : (
                    <Moon className="h-3.5 w-3.5" />
                  )}
                  Toggle Theme
                </span>
              </Command.Item>
              <Command.Item
                value="Toggle comparison period"
                onSelect={() =>
                  runAction(() =>
                    setFilters({
                      compareTo: filters.compareTo === 'previous' ? 'none' : 'previous',
                    }),
                  )
                }
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
              >
                <span>
                  Compare Period:{' '}
                  {filters.compareTo === 'previous' ? 'Disable' : 'Enable Previous'}
                </span>
              </Command.Item>
              <Command.Item
                value="Reset global filters"
                onSelect={() => runAction(() => resetFilters())}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Global Filters
                </span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
