export const MICROS_PER_UNIT = 1_000_000n;

export interface Money {
  readonly amountMicros: bigint;
  readonly currency: string;
}

export interface MoneyDto {
  readonly amountMicros: string;
  readonly currency: string;
}

const INTEGER_REGEX = /^-?\d+$/;
const DECIMAL_REGEX = /^(-?)(\d+)(?:\.(\d+))?$/;
const CURRENCY_REGEX = /^[A-Z]{3}$/;

export function assertValidCurrency(currency: string): void {
  if (!CURRENCY_REGEX.test(currency)) {
    throw new Error(`Invalid ISO 4217 currency code: "${currency}"`);
  }
}

/**
 * Parses a BigInt or integer string of micros into a bigint.
 * Never accepts floating-point JS numbers.
 */
export function parseMicros(value: string | bigint): bigint {
  if (typeof value === 'bigint') {
    return value;
  }
  const trimmed = value.trim();
  if (!INTEGER_REGEX.test(trimmed)) {
    throw new Error(`Invalid integer micros string: "${value}"`);
  }
  return BigInt(trimmed);
}

/**
 * Alias for parsing signed BigInt micros (e.g. grossProfitMicros / netProfitMicros).
 */
export function parseSignedMicros(value: string | bigint): bigint {
  return parseMicros(value);
}

/**
 * Converts a decimal currency string (e.g. Meta spend "12.50") into integer micros (12500000n)
 * using pure string/integer arithmetic (zero floating-point operations).
 * Rounds half-away-from-zero if more than 6 decimal places are present.
 */
export function decimalStringToMicros(decimalStr: string): bigint {
  const trimmed = decimalStr.trim();
  const match = DECIMAL_REGEX.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid decimal money string: "${decimalStr}"`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const wholePart = BigInt(match[2] ?? '0');
  const rawFraction = match[3] ?? '';

  const paddedFraction = rawFraction.padEnd(7, '0');
  const sixDigits = BigInt(paddedFraction.slice(0, 6));
  const seventhDigit = Number(paddedFraction[6] ?? '0');
  const roundedFraction = seventhDigit >= 5 ? sixDigits + 1n : sixDigits;

  return sign * (wholePart * MICROS_PER_UNIT + roundedFraction);
}

/**
 * Converts integer micros into a decimal string with exact fixed decimal places (default 2)
 * using integer division and rounding half-up.
 */
export function microsToDecimalString(
  microsInput: bigint | string,
  fractionDigits = 2,
): string {
  if (fractionDigits < 0 || fractionDigits > 6 || !Number.isInteger(fractionDigits)) {
    throw new Error(`fractionDigits must be an integer between 0 and 6`);
  }

  const micros = parseMicros(microsInput);
  const isNegative = micros < 0n;
  const absMicros = isNegative ? -micros : micros;

  const scaleDiff = 6 - fractionDigits;
  const divisor = 10n ** BigInt(scaleDiff);
  const halfDivisor = divisor / 2n;

  const scaled = (absMicros + halfDivisor) / divisor;
  const unitFactor = 10n ** BigInt(fractionDigits);
  const whole = scaled / unitFactor;
  const fraction = scaled % unitFactor;

  const signPrefix = isNegative && scaled > 0n ? '-' : '';
  if (fractionDigits === 0) {
    return `${signPrefix}${whole.toString()}`;
  }
  const fractionStr = fraction.toString().padStart(fractionDigits, '0');
  return `${signPrefix}${whole.toString()}.${fractionStr}`;
}

/**
 * Formats micros + currency for UI display (e.g. "USD 1,250.00").
 */
export function formatMoney(
  microsInput: bigint | string,
  currency: string,
  fractionDigits = 2,
): string {
  assertValidCurrency(currency);
  const decimalStr = microsToDecimalString(microsInput, fractionDigits);
  const [wholePart = '0', fractionPart] = decimalStr.split('.');
  const isNeg = wholePart.startsWith('-');
  const digits = isNeg ? wholePart.slice(1) : wholePart;
  const withCommas = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formattedNumber =
    fractionPart !== undefined
      ? `${isNeg ? '-' : ''}${withCommas}.${fractionPart}`
      : `${isNeg ? '-' : ''}${withCommas}`;
  return `${currency} ${formattedNumber}`;
}

/**
 * Formats signed micros + currency cleanly (e.g. "-USD 142.50" instead of "USD -142.50").
 */
export function formatSignedMoney(
  microsInput: bigint | string,
  currency: string,
  fractionDigits = 2,
  showPositiveSign = false,
): string {
  assertValidCurrency(currency);
  const micros = parseSignedMicros(microsInput);
  if (micros < 0n) {
    return `-${formatMoney(-micros, currency, fractionDigits)}`;
  }
  if (micros > 0n && showPositiveSign) {
    return `+${formatMoney(micros, currency, fractionDigits)}`;
  }
  return formatMoney(micros, currency, fractionDigits);
}

export function createMoney(amountMicros: bigint | string, currency: string): Money {
  assertValidCurrency(currency);
  return {
    amountMicros: parseMicros(amountMicros),
    currency,
  };
}

export function serializeMoney(money: Money): MoneyDto {
  return {
    amountMicros: money.amountMicros.toString(),
    currency: money.currency,
  };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: cannot add ${a.currency} and ${b.currency}`);
  }
  return {
    amountMicros: a.amountMicros + b.amountMicros,
    currency: a.currency,
  };
}

export function subtractMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: cannot subtract ${b.currency} from ${a.currency}`);
  }
  return {
    amountMicros: a.amountMicros - b.amountMicros,
    currency: a.currency,
  };
}

/**
 * Computes percentage change between current and previous BigInt values, rounded to 2 decimal places.
 * Returns null when previous is 0n.
 */
export function computePctChangeMicros(current: bigint, previous: bigint): number | null {
  if (previous === 0n) {
    return null;
  }
  const diffBasisPoints = ((current - previous) * 10_000n) / previous;
  return Number(diffBasisPoints) / 100;
}
