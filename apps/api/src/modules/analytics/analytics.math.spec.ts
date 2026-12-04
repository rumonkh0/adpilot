import {
  compareBigIntDesc,
  computeAovMicros,
  computeCpaMicros,
  computeCpcMicros,
  computeCpmMicros,
  computeGrossProfitMicros,
  computeLinearSlope,
  computeMarginPct,
  computeNetProfitMicros,
  computePoas,
  convertMicrosFx,
  fitDiminishingReturnsCurve,
  suggestNegativeKeyword,
} from './analytics.math';

describe('analytics.math', () => {
  it('computes BigInt CPC, CPM, CPA, AOV, FX, and unit-economics metrics without floats', () => {
    expect(computeCpcMicros(10_000_000n, 40)).toBe(250_000n);
    expect(computeCpcMicros(10_000_000n, 0)).toBe(0n);
    expect(computeCpmMicros(5_000_000n, 2_000)).toBe(2_500_000n);
    expect(computeCpmMicros(5_000_000n, 0)).toBe(0n);
    expect(computeCpaMicros(100_000_000n, 12.5)).toBe(8_000_000n);
    expect(computeCpaMicros(100_000_000n, 0)).toBe(0n);

    expect(computeAovMicros(300_000_000n, 4)).toBe(75_000_000n);
    expect(computeAovMicros(300_000_000n, 0)).toBe(0n);

    const grossProfit = computeGrossProfitMicros(
      100_000_000n,
      60_000_000n,
      5_000_000n,
      2_500_000n,
    );
    expect(grossProfit).toBe(32_500_000n);
    expect(computeNetProfitMicros(grossProfit, 40_000_000n)).toBe(-7_500_000n);
    expect(computeMarginPct(-7_500_000n, 100_000_000n)).toBe(-7.5);
    expect(computePoas(grossProfit, 25_000_000n)).toBe(1.3);
    expect(computePoas(grossProfit, 0n)).toBe(0);

    // 1 USD = 120 BDT (rateMicros = 120_000_000)
    expect(convertMicrosFx(2_000_000n, 120_000_000n)).toBe(240_000_000n);
    expect([10n, 50n, 20n].sort(compareBigIntDesc)).toEqual([50n, 20n, 10n]);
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
