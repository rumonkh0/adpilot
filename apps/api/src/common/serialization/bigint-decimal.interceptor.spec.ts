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

  it('converts Decimal-like objects and Dates to strings', () => {
    const fakeDecimal = {
      d: [12, 5000000],
      e: 1,
      s: 1,
      toString: () => '12.5000',
    };
    const date = new Date('2026-11-30T08:15:00.000Z');

    expect(
      serializeValueForJson({
        conversions: fakeDecimal,
        occurredAt: date,
        clicks: 1840,
      }),
    ).toEqual({
      conversions: '12.5000',
      occurredAt: '2026-11-30T08:15:00.000Z',
      clicks: 1840,
    });
  });
});
