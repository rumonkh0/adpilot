const DAY_CODES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayOfWeekCode = (typeof DAY_CODES)[number];

export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getDayOfWeekCodeUtc(dateStr: string): DayOfWeekCode {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  return DAY_CODES[dt.getUTCDay()] ?? 'mon';
}

export function isValidIanaTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function getTzParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

/**
 * Formats an instant as YYYY-MM-DD in the given IANA timezone (e.g. "Asia/Dhaka").
 */
export function formatIsoDateInTz(date: Date, timeZone: string): string {
  const p = getTzParts(date, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function localWallClockToUtc(
  dateStr: string,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string,
): Date {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number.parseInt(yStr ?? '1970', 10);
  const m = Number.parseInt(mStr ?? '1', 10);
  const d = Number.parseInt(dStr ?? '1', 10);

  const targetWallMs = Date.UTC(y, m - 1, d, hour, minute, second, ms);
  let candidateMs = targetWallMs;

  // Two iterations converge accurately across DST transitions
  for (let i = 0; i < 2; i += 1) {
    const p = getTzParts(new Date(candidateMs), timeZone);
    const observedWallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, ms);
    const deltaMs = targetWallMs - observedWallMs;
    if (deltaMs === 0) break;
    candidateMs += deltaMs;
  }

  return new Date(candidateMs);
}

/**
 * Computes inclusive UTC [startUtc, endUtc] bounds covering local calendar days [from, to]
 * in the target IANA timezone (e.g. "Asia/Dhaka" 00:00:00.000 to 23:59:59.999).
 */
export function getUtcBoundsForLocalDateRange(
  from: string,
  to: string,
  timeZone: string,
): { startUtc: Date; endUtc: Date } {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  return {
    startUtc: localWallClockToUtc(from, 0, 0, 0, 0, safeTz),
    endUtc: localWallClockToUtc(to, 23, 59, 59, 999, safeTz),
  };
}

export function addDaysUtc(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDateUtc(dt);
}

export function enumerateDatesUtc(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = addDaysUtc(cursor, 1);
  }
  return dates;
}

export interface DateChunk {
  readonly from: string;
  readonly to: string;
}

/**
 * Splits an inclusive [from, to] date range into chunks of at most `chunkDays` days
 * (used for backfill chunking per docs/ARCHITECTURE.md §10).
 */
export function splitDateChunks(from: string, to: string, chunkDays = 14): DateChunk[] {
  const chunks: DateChunk[] = [];
  let cursor = from;
  while (cursor <= to) {
    const candidateEnd = addDaysUtc(cursor, chunkDays - 1);
    const chunkEnd = candidateEnd <= to ? candidateEnd : to;
    chunks.push({ from: cursor, to: chunkEnd });
    cursor = addDaysUtc(chunkEnd, 1);
  }
  return chunks;
}
