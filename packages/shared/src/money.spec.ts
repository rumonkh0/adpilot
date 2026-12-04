import {
  addMoney,
  computePctChangeMicros,
  createMoney,
  decimalStringToMicros,
  formatMoney,
  formatSignedMoney,
  microsToDecimalString,
  parseMicros,
  parseSignedMicros,
  serializeMoney,
  subtractMoney,
} from './money';
import {
  CommonAnalyticsQuerySchema,
  HealthResponseSchema,
  MarketingProviderSchema,
  MicrosStringSchema,
  OrderStatusSchema,
  SignedMicrosStringSchema,
} from './schemas';

describe('Money utilities (BigInt micros)', () => {
  it('parses integer strings and bigints accurately', () => {
    expect(parseMicros('1250000')).toBe(1_250_000n);
    expect(parseMicros(50_000_000n)).toBe(50_000_000n);
    expect(() => parseMicros('12.50')).toThrow('Invalid integer micros string');
  });

  it('converts decimal currency strings to micros without floating-point errors', () => {
    expect(decimalStringToMicros('0.1')).toBe(100_000n);
    expect(decimalStringToMicros('0.2')).toBe(200_000n);
    expect(decimalStringToMicros('0.1') + decimalStringToMicros('0.2')).toBe(300_000n);
    expect(decimalStringToMicros('12.50')).toBe(12_500_000n);
    expect(decimalStringToMicros('19.9999995')).toBe(20_000_000n);
  });

  it('formats micros into fixed decimal strings and display currency strings', () => {
    expect(microsToDecimalString(1_250_000n, 2)).toBe('1.25');
    expect(microsToDecimalString('12500000000', 2)).toBe('12500.00');
    expect(formatMoney('12500000000', 'USD')).toBe('USD 12,500.00');
  });

  it('enforces currency matching on addition and subtraction', () => {
    const a = createMoney(20_000_000n, 'USD');
    const b = createMoney(5_000_000n, 'USD');
    const c = createMoney(5_000_000n, 'BDT');

    expect(serializeMoney(addMoney(a, b))).toEqual({
      amountMicros: '25000000',
      currency: 'USD',
    });
    expect(serializeMoney(subtractMoney(a, b))).toEqual({
      amountMicros: '15000000',
      currency: 'USD',
    });
    expect(() => addMoney(a, c)).toThrow('Currency mismatch');
  });

  it('computes percentage change accurately', () => {
    expect(computePctChangeMicros(32_000_000n, 20_000_000n)).toBe(60);
    expect(computePctChangeMicros(15_000_000n, 20_000_000n)).toBe(-25);
    expect(computePctChangeMicros(10_000_000n, 0n)).toBeNull();
  });

  it('parses signed micros and formats signed profit strings cleanly', () => {
    expect(parseSignedMicros('-142500000')).toBe(-142_500_000n);
    expect(formatSignedMoney(-142_500_000n, 'USD')).toBe('-USD 142.50');
    expect(formatSignedMoney(142_500_000n, 'BDT', 2, true)).toBe('+BDT 142.50');
    expect(formatSignedMoney(0n, 'USD', 2, true)).toBe('USD 0.00');
  });

  it('validates shared Zod schemas', () => {
    expect(MicrosStringSchema.safeParse('50000000').success).toBe(true);
    expect(MicrosStringSchema.safeParse('50.00').success).toBe(false);
    expect(SignedMicrosStringSchema.safeParse('-142500000').success).toBe(true);
    expect(OrderStatusSchema.parse('CANCELLED')).toBe('CANCELLED');
    expect(MarketingProviderSchema.parse('GA4')).toBe('GA4');

    const parsedHealth = HealthResponseSchema.parse({
      status: 'ok',
      mode: 'demo',
      version: '0.1.0',
      time: '2026-11-30T08:15:00.000Z',
    });
    expect(parsedHealth.mode).toBe('demo');

    const query = CommonAnalyticsQuerySchema.parse({ limit: '25' });
    expect(query.limit).toBe(25);
    expect(query.compareTo).toBe('previous');
  });
});
