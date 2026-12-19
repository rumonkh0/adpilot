import {
  Bell,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Globe,
  Inbox,
  LayoutDashboard,
  Plug,
  RefreshCw,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  Wand2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useOpenAlertsBadge } from '@/core/api';
import { NAVIGATION_GROUPS, type NavItemConfig } from '@/core/config/navigation';
import { Sheet, SheetContent } from '@/shared/ui';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';

const SIDEBAR_STORAGE_KEY = 'adpilot.sidebar_collapsed';

const ICON_MAP: Record<NavItemConfig['icon'], React.ComponentType<{ className?: string }>> = {
  'layout-dashboard': LayoutDashboard,
  search: Search,
  sparkles: Sparkles,
  'git-compare': GitCompare,
  inbox: Inbox,
  'wand-2': Wand2,
  bell: Bell,
  globe: Globe,
  plug: Plug,
  'refresh-cw': RefreshCw,
  'scroll-text': ScrollText,
  settings: Settings,
};

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') {
    return pathname === '/dashboard';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarNav({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}): React.ReactElement {
  const { pathname } = useLocation();
  const openAlerts = useOpenAlertsBadge();

  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Primary">
      {NAVIGATION_GROUPS.map((group) => (
        <div key={group.id}>
          {!collapsed && (
            <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {group.label}
            </div>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = ICON_MAP[item.icon];
              const active = isNavItemActive(pathname, item.href);

              const linkEl = (
                <Link
                  key={item.id}
                  to={item.href}
                  onClick={onNavigate}
                  className={cn(
                    'group flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium transition-colors duration-150',
                    active
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    collapsed && 'justify-center px-0',
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.id === 'alerts' && openAlerts.data && openAlerts.data.count > 0 && (
                    <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-rose-500">
                      {openAlerts.data.count}
                      {openAlerts.data.hasMore ? '+' : ''}
                    </span>
                  )}
                </Link>
              );

              if (collapsed) {
                return (
                  <Tooltip key={item.id}>
                    <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                    <TooltipContent side="right">
                      {item.label}
                      {item.shortcut ? ` (${item.shortcut})` : ''}
                    </TooltipContent>
                  </Tooltip>
                );
              }

              return linkEl;
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function MobileSidebar({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  const { pathname } = useLocation();

  useEffect(() => {
    onOpenChange(false);
  }, [pathname, onOpenChange]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-72 max-w-[85vw] p-0 md:hidden">
        <div className="flex h-14 items-center border-b border-border px-4">
          <Link to="/dashboard" onClick={() => onOpenChange(false)} className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              AP
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-foreground">
                AdPilot
              </div>
              <div className="truncate text-[11px] text-muted-foreground">Global Brand</div>
            </div>
          </Link>
        </div>
        <SidebarNav onNavigate={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

export function Sidebar(): React.ReactElement {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === '1') {
      setCollapsed(true);
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      return next;
    });
  };

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-card/70 transition-[width] duration-200 ease-out md:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <div className="flex h-14 items-center justify-between border-b border-border px-3.5">
        <Link
          to="/dashboard"
          className={cn(
            'flex items-center gap-2.5 overflow-hidden',
            collapsed && 'justify-center',
          )}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
            AP
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-foreground">
                AdPilot
              </div>
              <div className="truncate text-[11px] text-muted-foreground">Global Brand</div>
            </div>
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Collapse sidebar"
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="flex justify-center border-b border-border py-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Expand sidebar"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <SidebarNav collapsed={collapsed} />
    </aside>
  );
}
