import { Prisma } from '@prisma/client';
import { serializeValueForJson } from './bigint-decimal.interceptor';

describe('serializeValueForJson', () => {
  it('converts BigInt values to strings recursively', () => {
    const payload = {
      costMicros: 12_500_000n,
      currency: 'USD',
      nested: [{ revenueMicros: 46_200_000_000n }],
    };

    expect(serializeValueForJson(payload)).toEqual({
      costMicros: '12500000',
      currency: 'USD',
      nested: [{ revenueMicros: '46200000000' }],
    });
  });

  it('converts real Prisma.Decimal objects and Dates to strings', () => {
    const conversions = new Prisma.Decimal('12.5000');
    const impressionShare = new Prisma.Decimal('0.7150');
    const date = new Date('2026-11-30T08:15:00.000Z');

    const serialized = serializeValueForJson({
      conversions,
      impressionShare,
      occurredAt: date,
      clicks: 1840,
    }) as Record<string, unknown>;

    expect(typeof serialized['conversions']).toBe('string');
    expect(serialized['conversions']).toBe('12.5');
    expect(typeof serialized['impressionShare']).toBe('string');
    expect(serialized['impressionShare']).toBe('0.715');
    expect(serialized['occurredAt']).toBe('2026-11-30T08:15:00.000Z');
    expect(serialized['clicks']).toBe(1840);
  });
});
