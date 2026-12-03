import type { Platform } from '@adpilot/shared';
import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { getDefaultDateRange } from '@/shared/utils/dates';

const GlobalFilterParamsSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  platform: z.enum(['GOOGLE', 'META']).optional(),
  accountId: z.string().uuid().optional(),
  compareTo: z.enum(['none', 'previous']).optional(),
});

export interface GlobalFilters {
  from: string;
  to: string;
  platform?: Platform;
  accountId?: string;
  compareTo: 'none' | 'previous';
}

interface GlobalFilterContextValue {
  filters: GlobalFilters;
  setFilters: (patch: Partial<GlobalFilters>) => void;
  resetFilters: () => void;
  toQueryParams: (overrides?: Partial<GlobalFilters>) => Record<string, string | undefined>;
}

const GlobalFilterContext = createContext<GlobalFilterContextValue | null>(null);

export function GlobalFilterProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo<GlobalFilters>(() => {
    const defaults = getDefaultDateRange();
    const raw = {
      from: searchParams.get('from') ?? undefined,
      to: searchParams.get('to') ?? undefined,
      platform: searchParams.get('platform') ?? undefined,
      accountId: searchParams.get('accountId') ?? undefined,
      compareTo: searchParams.get('compareTo') ?? undefined,
    };
    const parsed = GlobalFilterParamsSchema.safeParse(raw);
    const data = parsed.success ? parsed.data : {};

    return {
      from: data.from ?? defaults.from,
      to: data.to ?? defaults.to,
      platform: data.platform,
      accountId: data.accountId,
      compareTo: data.compareTo ?? 'previous',
    };
  }, [searchParams]);

  const setFilters = useCallback(
    (patch: Partial<GlobalFilters>) => {
      const nextParams = new URLSearchParams(searchParams);
      const merged: GlobalFilters = { ...filters, ...patch };

      nextParams.set('from', merged.from);
      nextParams.set('to', merged.to);
      nextParams.set('compareTo', merged.compareTo);

      if (merged.platform) {
        nextParams.set('platform', merged.platform);
      } else {
        nextParams.delete('platform');
      }

      if (merged.accountId) {
        nextParams.set('accountId', merged.accountId);
      } else {
        nextParams.delete('accountId');
      }

      setSearchParams(nextParams, { replace: true });
    },
    [filters, searchParams, setSearchParams],
  );

  const resetFilters = useCallback(() => {
    const defaults = getDefaultDateRange();
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('from', defaults.from);
    nextParams.set('to', defaults.to);
    nextParams.set('compareTo', 'previous');
    nextParams.delete('platform');
    nextParams.delete('accountId');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const toQueryParams = useCallback(
    (overrides?: Partial<GlobalFilters>): Record<string, string | undefined> => {
      const merged = { ...filters, ...overrides };
      return {
        from: merged.from,
        to: merged.to,
        platform: merged.platform,
        accountId: merged.accountId,
        compareTo: merged.compareTo,
      };
    },
    [filters],
  );

  const value = useMemo<GlobalFilterContextValue>(
    () => ({ filters, setFilters, resetFilters, toQueryParams }),
    [filters, setFilters, resetFilters, toQueryParams],
  );

  return (
    <GlobalFilterContext.Provider value={value}>{children}</GlobalFilterContext.Provider>
  );
}

export function useGlobalFilters(): GlobalFilterContextValue {
  const ctx = useContext(GlobalFilterContext);
  if (!ctx) {
    throw new Error('useGlobalFilters must be used inside GlobalFilterProvider');
  }
  return ctx;
}
