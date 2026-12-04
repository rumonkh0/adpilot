import {
  formatIsoDateInTz,
  getDayOfWeekCodeUtc,
  getUtcBoundsForLocalDateRange,
  isValidIanaTimeZone,
} from './date.utils';

describe('date.utils timezone helpers', () => {
  it('validates IANA timezones', () => {
    expect(isValidIanaTimeZone('Asia/Dhaka')).toBe(true);
    expect(isValidIanaTimeZone('America/New_York')).toBe(true);
    expect(isValidIanaTimeZone('Invalid/Zone_Name')).toBe(false);
  });

  it('buckets late-night UTC timestamps into the next calendar day in Asia/Dhaka (+06:00)', () => {
    // 2026-11-15 20:30 UTC === 2026-11-16 02:30 Asia/Dhaka
    const instant = new Date('2026-11-15T20:30:00.000Z');
    expect(formatIsoDateInTz(instant, 'UTC')).toBe('2026-11-15');
    expect(formatIsoDateInTz(instant, 'Asia/Dhaka')).toBe('2026-11-16');
  });

  it('computes exact UTC bounds for local date ranges in Asia/Dhaka', () => {
    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(
      '2026-11-15',
      '2026-11-15',
      'Asia/Dhaka',
    );
    expect(startUtc.toISOString()).toBe('2026-11-14T18:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-11-15T17:59:59.999Z');
  });

  it('handles DST shifts accurately in America/New_York', () => {
    // 2026-11-01 is US Fall Back day (EDT -04:00 -> EST -05:00 at 02:00 local)
    const { startUtc, endUtc } = getUtcBoundsForLocalDateRange(
      '2026-11-01',
      '2026-11-01',
      'America/New_York',
    );
    expect(startUtc.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-11-02T04:59:59.999Z');
  });

  it('computes day-of-week codes deterministically from ISO dates', () => {
    expect(getDayOfWeekCodeUtc('2026-11-28')).toBe('sat');
    expect(getDayOfWeekCodeUtc('2026-11-29')).toBe('sun');
    expect(getDayOfWeekCodeUtc('2026-11-30')).toBe('mon');
  });
});
