import type { Platform } from '@adpilot/shared';
import { Calendar, RotateCcw } from 'lucide-react';
import React from 'react';
import { useAdAccounts } from '@/core/api';
import { PLATFORM_LIST } from '@/core/config/platforms';
import { useGlobalFilters } from '@/core/workspace';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import {
  DATE_PRESET_LABELS,
  detectDatePreset,
  getPresetDateRange,
  type DatePresetKey,
} from '@/shared/utils/dates';

export function FilterBar({
  hidePlatform = false,
  hideAccount = false,
  hideCompare = false,
}: {
  hidePlatform?: boolean;
  hideAccount?: boolean;
  hideCompare?: boolean;
}): React.ReactElement {
  const { filters, setFilters, resetFilters } = useGlobalFilters();
  const { data: accounts = [] } = useAdAccounts();

  const currentPreset = detectDatePreset(filters.from, filters.to);
  const visibleAccounts = filters.platform
    ? accounts.filter((a) => a.platform === filters.platform)
    : accounts;

  const handlePresetChange = (value: string) => {
    const preset = value as DatePresetKey;
    if (preset === 'custom') {
      return;
    }
    const range = getPresetDateRange(preset);
    setFilters({ from: range.from, to: range.to });
  };

  const handlePlatformSelect = (platform?: Platform) => {
    const nextAccountValid =
      !filters.accountId ||
      accounts.some((a) => a.id === filters.accountId && (!platform || a.platform === platform));
    setFilters({
      platform,
      accountId: nextAccountValid ? filters.accountId : undefined,
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card/60 p-2.5">
      <div className="flex w-full items-center gap-1.5 sm:w-auto">
        <Calendar className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <Select value={currentPreset} onValueChange={handlePresetChange}>
          <SelectTrigger className="h-8 w-full text-xs sm:w-[145px]">
            <SelectValue placeholder="Date preset" />
          </SelectTrigger>
          <SelectContent>
            {(['7d', '14d', '30d', '90d', 'this_month', 'last_month', 'custom'] as DatePresetKey[]).map(
              (key) => (
                <SelectItem key={key} value={key} disabled={key === 'custom'}>
                  {DATE_PRESET_LABELS[key]}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>
      </div>

      <div className="flex w-full items-center gap-1.5 sm:w-auto">
        <Input
          type="date"
          aria-label="Start date"
          value={filters.from}
          max={filters.to}
          onChange={(e) => {
            if (e.target.value) {
              setFilters({ from: e.target.value });
            }
          }}
          className="h-8 min-w-0 flex-1 text-xs tabular-nums sm:w-[132px] sm:flex-none"
        />
        <span className="shrink-0 text-xs text-muted-foreground">to</span>
        <Input
          type="date"
          aria-label="End date"
          value={filters.to}
          min={filters.from}
          onChange={(e) => {
            if (e.target.value) {
              setFilters({ to: e.target.value });
            }
          }}
          className="h-8 min-w-0 flex-1 text-xs tabular-nums sm:w-[132px] sm:flex-none"
        />
      </div>

      {!hidePlatform && (
        <div
          className="inline-flex h-8 max-w-full items-center overflow-x-auto rounded-md border border-input bg-background p-0.5"
          role="group"
          aria-label="Platform filter"
        >
          <button
            type="button"
            onClick={() => handlePlatformSelect(undefined)}
            className={cn(
              'shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors',
              !filters.platform
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            All
          </button>
          {PLATFORM_LIST.map((p) => {
            const active = filters.platform === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePlatformSelect(p.id)}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: active ? '#ffffff' : p.color }}
                />
                {p.shortLabel}
              </button>
            );
          })}
        </div>
      )}

      {!hideAccount && (
        <Select
          value={filters.accountId ?? 'ALL'}
          onValueChange={(val) =>
            setFilters({ accountId: val === 'ALL' ? undefined : val })
          }
        >
          <SelectTrigger className="h-8 w-full text-xs sm:w-[190px]">
            <SelectValue placeholder="All ad accounts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All ad accounts</SelectItem>
            {visibleAccounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {account.name} ({account.currency})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {!hideCompare && (
        <label className="flex cursor-pointer items-center gap-2 px-1 text-xs text-muted-foreground sm:ml-auto">
          <Switch
            checked={filters.compareTo === 'previous'}
            onCheckedChange={(checked) =>
              setFilters({ compareTo: checked ? 'previous' : 'none' })
            }
          />
          <span>Compare previous</span>
        </label>
      )}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={resetFilters}
        className="h-8 px-2 text-xs text-muted-foreground"
        title="Reset filters"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
