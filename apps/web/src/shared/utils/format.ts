import { formatMoney, formatSignedMoney, microsToDecimalString, parseMicros } from '@adpilot/shared';

export function fmtMoney(
  microsInput: bigint | string,
  currency: string,
  fractionDigits = 2,
): string {
  return formatMoney(microsInput, currency, fractionDigits);
}

export function fmtSignedMoney(
  microsInput: bigint | string,
  currency: string,
  fractionDigits = 2,
): string {
  return formatSignedMoney(microsInput, currency, fractionDigits);
}

export function fmtSignedMoneyCompact(microsInput: bigint | string, currency: string): string {
  const micros = parseMicros(microsInput);
  if (micros < 0n) {
    return `-${fmtMoneyCompact(-micros, currency)}`;
  }
  return fmtMoneyCompact(micros, currency);
}

/**
 * Formats bigint/string micros into a compact currency string (e.g. "USD 12.5K")
 * using exact BigInt integer division rather than JS floating-point math.
 */
export function fmtMoneyCompact(microsInput: bigint | string, currency: string): string {
  const micros = parseMicros(microsInput);
  const abs = micros < 0n ? -micros : micros;
  const sign = micros < 0n ? '-' : '';
  const wholeUnits = abs / 1_000_000n;

  const formatScaled = (divisor: bigint, suffix: string): string => {
    const tenths = (wholeUnits * 10n) / divisor;
    const major = tenths / 10n;
    const minor = tenths % 10n;
    return minor === 0n
      ? `${currency} ${sign}${major.toString()}${suffix}`
      : `${currency} ${sign}${major.toString()}.${minor.toString()}${suffix}`;
  };

  if (wholeUnits >= 1_000_000_000n) {
    return formatScaled(1_000_000_000n, 'B');
  }
  if (wholeUnits >= 1_000_000n) {
    return formatScaled(1_000_000n, 'M');
  }
  if (wholeUnits >= 10_000n) {
    return formatScaled(1_000n, 'K');
  }
  if (wholeUnits >= 1_000n) {
    return formatMoney(micros, currency, 0);
  }
  return formatMoney(micros, currency, 2);
}

/**
 * Converts micros string/bigint to a JS number strictly for Recharts axis/bar geometry.
 * Never use this for labels, tooltips, tables, totals, or form values.
 */
export function microsToChartNumber(microsInput: bigint | string): number {
  const micros = parseMicros(microsInput);
  const cents = micros / 10_000n;
  return Number(cents) / 100;
}

/**
 * Converts a decimal string (e.g. conversions "610.0000") to a JS number strictly
 * for chart geometry.
 */
export function decimalToChartNumber(decimalStr: string): number {
  const trimmed = decimalStr.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return 0;
  }
  const [whole = '0', frac = ''] = trimmed.split('.');
  const isNeg = whole.startsWith('-');
  const absWhole = BigInt(isNeg ? whole.slice(1) : whole);
  const paddedFrac = (frac + '0000').slice(0, 4);
  const scaled = absWhole * 10_000n + BigInt(paddedFrac);
  const signed = isNeg ? -scaled : scaled;
  return Number(signed) / 10_000;
}

export function fmtPct(ratio: number | null | undefined, digits = 2): string {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) {
    return '—';
  }
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function fmtPctDirect(pct: number | null | undefined, digits = 1): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return '—';
  }
  return `${pct.toFixed(digits)}%`;
}

export function fmtDelta(pct: number | null | undefined, digits = 1): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return '—';
  }
  const prefix = pct > 0 ? '+' : '';
  return `${prefix}${pct.toFixed(digits)}%`;
}

export function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

export function fmtRoas(roas: number | null | undefined, digits = 2): string {
  if (roas === null || roas === undefined || Number.isNaN(roas)) {
    return '—';
  }
  return `${roas.toFixed(digits)}x`;
}

export function fmtDecimal(decimalStr: string | null | undefined, maxFractionDigits = 2): string {
  if (!decimalStr) {
    return '—';
  }
  const trimmed = decimalStr.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return decimalStr;
  }
  const [whole = '0', frac = ''] = trimmed.split('.');
  const isNeg = whole.startsWith('-');
  const digits = isNeg ? whole.slice(1) : whole;
  const formattedWhole = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const trimmedFrac = frac.slice(0, maxFractionDigits).replace(/0+$/, '');
  if (!trimmedFrac) {
    return `${isNeg ? '-' : ''}${formattedWhole}`;
  }
  return `${isNeg ? '-' : ''}${formattedWhole}.${trimmedFrac}`;
}

export function fmtDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split('-').map((part) => Number(part));
  const date = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, day ?? 1));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function fmtShortDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split('-').map((part) => Number(part));
  const date = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, day ?? 1));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function fmtDateTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) {
    return '—';
  }
  const parsed = new Date(isoUtc);
  if (Number.isNaN(parsed.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(parsed);
}

export function microsToDecimalInput(microsInput: bigint | string): string {
  return microsToDecimalString(microsInput, 2);
}

export function fmtDurationSec(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds) || seconds < 0) {
    return '—';
  }
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) {
    return `${secs}s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
