import {
  computeCpaMicros,
  computeCpcMicros,
  computeLinearSlope,
  fitDiminishingReturnsCurve,
  suggestNegativeKeyword,
} from './analytics.math';

describe('analytics.math', () => {
  it('computes BigInt CPC and CPA micros without floats', () => {
    expect(computeCpcMicros(10_000_000n, 40)).toBe(250_000n);
    expect(computeCpcMicros(10_000_000n, 0)).toBe(0n);
    expect(computeCpaMicros(100_000_000n, 12.5)).toBe(8_000_000n);
    expect(computeCpaMicros(100_000_000n, 0)).toBe(0n);
  });

  it('computes linear slopes for rising frequency and falling CTR', () => {
    expect(computeLinearSlope([1.8, 2.2, 2.6, 3.0, 3.4])).toBeCloseTo(0.4, 5);
    expect(computeLinearSlope([0.024, 0.02, 0.016, 0.012])).toBeCloseTo(-0.004, 5);
  });

  it('fits a power-law diminishing returns curve and computes marginal ROAS accurately', () => {
    // True curve: revenue = 10 * spend^0.75
    const points = [20, 40, 60, 80, 100, 120, 150].map((spendUsd) => ({
      spendUsd,
      revenueUsd: 10 * Math.pow(spendUsd, 0.75),
    }));

    const fit = fitDiminishingReturnsCurve(points);
    expect(fit.beta).toBeCloseTo(0.75, 2);
    expect(fit.r2).toBeGreaterThan(0.99);
    // At spend=100, average ROAS = 10 * 100^(-0.25) ~= 3.162, marginal ROAS = 0.75 * avgRoas ~= 2.37
    expect(fit.marginalRoasAt(100)).toBeCloseTo(2.37, 1);
    expect(fit.marginalRoasAt(200)).toBeLessThan(fit.marginalRoasAt(50));
  });

  it('extracts high-signal negative keyword phrases for waste terms', () => {
    expect(suggestNegativeKeyword('free ad templates')).toEqual({
      text: 'free',
      matchType: 'PHRASE',
    });
    expect(suggestNegativeKeyword('marketing intern jobs near me')).toEqual({
      text: 'jobs',
      matchType: 'PHRASE',
    });
    expect(suggestNegativeKeyword('unrelated brand query')).toEqual({
      text: 'unrelated brand query',
      matchType: 'EXACT',
    });
  });
});
