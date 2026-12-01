export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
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
