import {
  ChevronRight,
  Command,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/auth';
import { ALL_NAV_ITEMS } from '@/core/config/navigation';
import { useTheme } from '@/core/theme';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui';
import { ModeBadge } from './ModeBadge';

function useBreadcrumbs(): Array<{ label: string; href: string }> {
  const { pathname } = useLocation();
  if (pathname === '/dashboard') {
    return [{ label: 'Overview', href: '/dashboard' }];
  }

  const matched = ALL_NAV_ITEMS.find(
    (item) => item.href !== '/dashboard' && pathname.startsWith(item.href),
  );
  if (matched) {
    return [
      { label: 'Workspace', href: '/dashboard' },
      { label: matched.label, href: matched.href },
    ];
  }

  if (pathname.startsWith('/campaigns/')) {
    return [
      { label: 'Workspace', href: '/dashboard' },
      { label: 'Campaign Detail', href: pathname },
    ];
  }

  return [{ label: 'Workspace', href: '/dashboard' }];
}

export function Topbar({
  onOpenCommand,
  onOpenMobileNav,
}: {
  onOpenCommand: () => void;
  onOpenMobileNav?: () => void;
}): React.ReactElement {
  const breadcrumbs = useBreadcrumbs();
  const { resolvedTheme, setTheme } = useTheme();
  const { state, logout } = useAuth();
  const navigate = useNavigate();

  const actorLabel =
    state.status === 'authenticated'
      ? state.me?.user?.email ?? state.me?.actor ?? 'Demo Token'
      : 'Guest';
  const authModeLabel =
    state.status === 'authenticated'
      ? state.mode === 'jwt'
        ? 'Admin JWT'
        : 'Demo Token'
      : 'Signed Out';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/85 px-3 backdrop-blur-md md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {onOpenMobileNav && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="h-8 w-8 shrink-0 md:hidden"
          >
            <Menu className="h-4 w-4" />
          </Button>
        )}
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.href}>
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                {isLast ? (
                  <span className="truncate font-medium text-foreground">{crumb.label}</span>
                ) : (
                  <Link
                    to={crumb.href}
                    className="hidden shrink-0 text-muted-foreground transition-colors hover:text-foreground sm:inline"
                  >
                    {crumb.label}
                  </Link>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <Button
          variant="outline"
          size="icon"
          onClick={onOpenCommand}
          aria-label="Search or jump"
          className="h-8 w-8 sm:hidden"
        >
          <Command className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onOpenCommand}
          className="hidden h-8 gap-2 px-2.5 text-xs text-muted-foreground sm:inline-flex"
        >
          <Command className="h-3.5 w-3.5" />
          <span>Search or jump…</span>
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ⌘K
          </kbd>
        </Button>

        <ModeBadge />

        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        >
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-2 px-2 sm:px-2.5 text-xs">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="hidden max-w-[140px] truncate sm:inline">{actorLabel}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span className="truncate font-normal text-foreground">{actorLabel}</span>
              <Badge variant="secondary" className="text-[10px]">
                {authModeLabel}
              </Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/login')}>
              <LogIn className="h-3.5 w-3.5" />
              <span>Switch to Admin Login</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void handleLogout()}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
