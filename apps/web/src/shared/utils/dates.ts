export type DatePresetKey =
  | '7d'
  | '14d'
  | '30d'
  | '90d'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface DateRange {
  from: string;
  to: string;
}

function toUtcIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addUtcDays(date: Date, days: number): Date {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export function getYesterdayUtc(): Date {
  const now = new Date();
  return addUtcDays(
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
    -1,
  );
}

export function getDefaultDateRange(): DateRange {
  return getPresetDateRange('30d');
}

export function getPresetDateRange(preset: Exclude<DatePresetKey, 'custom'>): DateRange {
  const yesterday = getYesterdayUtc();
  const now = new Date();

  switch (preset) {
    case '7d':
      return { from: toUtcIsoDate(addUtcDays(yesterday, -6)), to: toUtcIsoDate(yesterday) };
    case '14d':
      return { from: toUtcIsoDate(addUtcDays(yesterday, -13)), to: toUtcIsoDate(yesterday) };
    case '30d':
      return { from: toUtcIsoDate(addUtcDays(yesterday, -29)), to: toUtcIsoDate(yesterday) };
    case '90d':
      return { from: toUtcIsoDate(addUtcDays(yesterday, -89)), to: toUtcIsoDate(yesterday) };
    case 'this_month': {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const end = yesterday >= start ? yesterday : start;
      return { from: toUtcIsoDate(start), to: toUtcIsoDate(end) };
    }
    case 'last_month': {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
      return { from: toUtcIsoDate(start), to: toUtcIsoDate(end) };
    }
  }
}

export function detectDatePreset(from: string, to: string): DatePresetKey {
  const presets: Array<Exclude<DatePresetKey, 'custom'>> = [
    '7d',
    '14d',
    '30d',
    '90d',
    'this_month',
    'last_month',
  ];
  for (const key of presets) {
    const range = getPresetDateRange(key);
    if (range.from === from && range.to === to) {
      return key;
    }
  }
  return 'custom';
}

export const DATE_PRESET_LABELS: Record<DatePresetKey, string> = {
  '7d': 'Last 7 days',
  '14d': 'Last 14 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  this_month: 'This month',
  last_month: 'Last month',
  custom: 'Custom range',
};
