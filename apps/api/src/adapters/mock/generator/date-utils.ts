const DAY_CODES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayOfWeekCode = (typeof DAY_CODES)[number];

export function parseIsoDateUtc(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysUtc(dateStr: string, deltaDays: number): string {
  const dt = parseIsoDateUtc(dateStr);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDateUtc(dt);
}

export function generateDateRange(endDate: string, totalDays: number): string[] {
  const start = addDaysUtc(endDate, -(totalDays - 1));
  const dates: string[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    dates.push(addDaysUtc(start, i));
  }
  return dates;
}

export function getDayOfWeekCode(dateStr: string): DayOfWeekCode {
  const dt = parseIsoDateUtc(dateStr);
  return DAY_CODES[dt.getUTCDay()] ?? 'mon';
}

export function diffDaysUtc(fromDate: string, toDate: string): number {
  const ms = parseIsoDateUtc(toDate).getTime() - parseIsoDateUtc(fromDate).getTime();
  return Math.round(ms / 86_400_000);
}
