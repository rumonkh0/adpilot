import { CampaignsAnalyticsResponseSchema, type CampaignTableRow } from '@adpilot/shared';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { ArrowRight, Loader2, Moon, RotateCcw, Search, Sun } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '@/core/api';
import { NAVIGATION_GROUPS } from '@/core/config/navigation';
import { useTheme } from '@/core/theme';
import { useGlobalFilters } from '@/core/workspace';
import { PlatformBadge, StatusBadge } from '@/shared/patterns';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui';
import { fmtMoney, fmtRoas } from '@/shared/utils/format';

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

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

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

  useEffect(() => {
    if (!open) {
      setSearch('');
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, search]);

  const campaignSearchEnabled = open && debouncedSearch.length >= 2;
  const campaignsQuery = useQuery({
    queryKey: [
      'command-palette',
      'campaigns',
      debouncedSearch,
      filters.from,
      filters.to,
    ] as const,
    queryFn: ({ signal }) =>
      apiClient.get(
        '/analytics/campaigns',
        CampaignsAnalyticsResponseSchema,
        {
          level: 'campaign',
          q: debouncedSearch,
          limit: 8,
          from: filters.from,
          to: filters.to,
        },
        signal,
      ),
    enabled: campaignSearchEnabled,
    staleTime: 30_000,
  });

  const normalized = search.trim().toLowerCase();

  const filteredNavGroups = useMemo(() => {
    if (!normalized) return NAVIGATION_GROUPS;
    return NAVIGATION_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const hay = `${item.label} ${item.description ?? ''} ${group.label} ${item.shortcut ?? ''}`.toLowerCase();
        return hay.includes(normalized);
      }),
    })).filter((g) => g.items.length > 0);
  }, [normalized]);

  const workspaceActions = useMemo(
    () => [
      {
        id: 'toggle-theme',
        keywords: 'toggle dark light theme appearance',
        label: 'Toggle Theme',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        run: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'toggle-compare',
        keywords: 'toggle comparison period previous',
        label: `Compare Period: ${filters.compareTo === 'previous' ? 'Disable' : 'Enable Previous'}`,
        icon: null,
        run: () =>
          setFilters({
            compareTo: filters.compareTo === 'previous' ? 'none' : 'previous',
          }),
      },
      {
        id: 'reset-filters',
        keywords: 'reset global filters dates platform account',
        label: 'Reset Global Filters',
        icon: RotateCcw,
        run: () => resetFilters(),
      },
    ],
    [resolvedTheme, setTheme, filters.compareTo, setFilters, resetFilters],
  );

  const filteredActions = useMemo(() => {
    if (!normalized) return workspaceActions;
    return workspaceActions.filter((a) =>
      `${a.label} ${a.keywords}`.toLowerCase().includes(normalized),
    );
  }, [normalized, workspaceActions]);

  const campaigns: CampaignTableRow[] = campaignSearchEnabled
    ? (campaignsQuery.data?.data ?? [])
    : [];

  const runAction = (fn: () => void) => {
    setSearch('');
    onOpenChange(false);
    fn();
  };

  const hasAnyResults =
    filteredNavGroups.length > 0 ||
    filteredActions.length > 0 ||
    campaigns.length > 0 ||
    (campaignSearchEnabled && campaignsQuery.isLoading);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Command Palette</DialogTitle>
        <Command shouldFilter={false} className="bg-popover text-popover-foreground">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Jump to campaign (2+ chars), view, or workspace action…"
              className="flex h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {campaignSearchEnabled && campaignsQuery.isFetching && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
            )}
          </div>
          <Command.List className="max-h-96 overflow-y-auto p-2">
            {!hasAnyResults && (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No matching campaigns, views, or commands.
              </div>
            )}

            {campaignSearchEnabled && (
              <Command.Group
                heading="Campaigns"
                className="px-1 py-1 text-[11px] font-semibold text-muted-foreground"
              >
                {campaignsQuery.isLoading ? (
                  <div className="px-2.5 py-2 text-xs text-muted-foreground">
                    Searching campaigns…
                  </div>
                ) : campaignsQuery.isError ? (
                  <div className="px-2.5 py-2 text-xs text-muted-foreground">
                    Unable to search campaigns right now.
                  </div>
                ) : campaigns.length === 0 ? (
                  <div className="px-2.5 py-2 text-xs text-muted-foreground">
                    No campaigns matching “{debouncedSearch}”.
                  </div>
                ) : (
                  campaigns.map((campaign) => (
                    <Command.Item
                      key={campaign.id}
                      value={`campaign-${campaign.id}`}
                      onSelect={() => runAction(() => navigate(`/campaigns/${campaign.id}`))}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <PlatformBadge platform={campaign.platform} />
                        <span className="truncate font-medium">{campaign.name}</span>
                        <StatusBadge status={campaign.status} />
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {fmtMoney(campaign.metrics.costMicros, campaign.currency, 0)} ·{' '}
                        {fmtRoas(campaign.metrics.roas)}
                      </span>
                    </Command.Item>
                  ))
                )}
              </Command.Group>
            )}

            {filteredNavGroups.map((group) => (
              <Command.Group
                key={group.id}
                heading={group.label}
                className="px-1 py-1 text-[11px] font-semibold text-muted-foreground"
              >
                {group.items.map((item) => (
                  <Command.Item
                    key={item.id}
                    value={item.id}
                    onSelect={() => runAction(() => navigate(item.href))}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
                  >
                    <span>{item.label}</span>
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      {item.shortcut && (
                        <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                          {item.shortcut}
                        </kbd>
                      )}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            ))}

            {filteredActions.length > 0 && (
              <Command.Group
                heading="Workspace Actions"
                className="px-1 py-1 text-[11px] font-semibold text-muted-foreground"
              >
                {filteredActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <Command.Item
                      key={action.id}
                      value={action.id}
                      onSelect={() => runAction(action.run)}
                      className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs text-foreground aria-selected:bg-accent"
                    >
                      <span className="flex items-center gap-2">
                        {Icon && <Icon className="h-3.5 w-3.5" />}
                        {action.label}
                      </span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
