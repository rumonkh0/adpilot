import { SampleConfidence } from '@adpilot/shared';

export function roundTo(val: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
}

export function computeCtr(clicks: number, impressions: number): number {
  if (impressions <= 0) return 0;
  return roundTo(clicks / impressions, 4);
}

export function computeCpcMicros(costMicros: bigint, clicks: number): bigint {
  if (clicks <= 0) return 0n;
  return costMicros / BigInt(clicks);
}

export function computeCpaMicros(costMicros: bigint, conversions: number): bigint {
  const scaledConv = BigInt(Math.round(conversions * 10_000));
  if (scaledConv <= 0n) return 0n;
  return (costMicros * 10_000n) / scaledConv;
}

export function computeRoas(conversionValueMicros: bigint, costMicros: bigint): number {
  if (costMicros <= 0n) return 0;
  return roundTo(Number(conversionValueMicros) / Number(costMicros), 2);
}

export function computeDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return roundTo(((current - previous) / previous) * 100, 1);
}

export function computeBigIntDeltaPct(current: bigint, previous: bigint): number | null {
  if (previous === 0n) return null;
  const diffBps = ((current - previous) * 10_000n) / previous;
  return roundTo(Number(diffBps) / 100, 1);
}

/**
 * Computes Ordinary Least Squares slope across evenly spaced observations [0..n-1].
 */
export function computeLinearSlope(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    const y = values[i] ?? 0;
    sumX += i;
    sumY += y;
    sumXY += i * y;
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return 0;
  return (n * sumXY - sumX * sumY) / denom;
}

export interface DiminishingReturnsFit {
  readonly alpha: number;
  readonly beta: number;
  readonly r2: number;
  readonly predictRevenue: (spendUsd: number) => number;
  readonly marginalRoasAt: (spendUsd: number) => number;
}

/**
 * Fits a power-law diminishing returns curve: revenue = alpha * spend^beta
 * via OLS in log-log space. Returns alpha, beta, R^2, revenue predictor, and marginal ROAS derivative.
 */
export function fitDiminishingReturnsCurve(
  points: ReadonlyArray<{ spendUsd: number; revenueUsd: number }>,
): DiminishingReturnsFit {
  const spendPoints = points.filter((p) => p.spendUsd > 0);
  const valid = spendPoints.filter((p) => p.revenueUsd > 0);
  if (valid.length < 3) {
    const totalSpend = spendPoints.reduce((s, p) => s + p.spendUsd, 0);
    const totalRev = spendPoints.reduce((s, p) => s + p.revenueUsd, 0);
    const avgRoas = totalSpend > 0 ? totalRev / totalSpend : 0;
    const beta = 0.75;
    const avgDailySpend = spendPoints.length > 0 ? totalSpend / spendPoints.length : 50;
    const alpha = avgRoas * Math.pow(Math.max(1, avgDailySpend), 1 - beta);
    return {
      alpha,
      beta,
      r2: 0,
      predictRevenue: (spend) => (spend > 0 ? alpha * Math.pow(spend, beta) : 0),
      marginalRoasAt: (spend) => (spend > 0 ? alpha * beta * Math.pow(spend, beta - 1) : 0),
    };
  }

  const xs = valid.map((p) => Math.log(p.spendUsd));
  const ys = valid.map((p) => Math.log(p.revenueUsd));
  const n = xs.length;

  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let ssXX = 0;
  let ssXY = 0;
  let ssYY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    ssXX += dx * dx;
    ssXY += dx * dy;
    ssYY += dy * dy;
  }

  const rawBeta = ssXX > 0 ? ssXY / ssXX : 0.75;
  const beta = Math.max(0.25, Math.min(0.98, rawBeta));
  const intercept = meanY - beta * meanX;
  const alpha = Math.exp(intercept);

  let ssRes = 0;
  for (let i = 0; i < n; i += 1) {
    const predY = intercept + beta * xs[i]!;
    const err = ys[i]! - predY;
    ssRes += err * err;
  }

  const r2 = ssYY > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssYY)) : 0.5;

  return {
    alpha,
    beta,
    r2: roundTo(r2, 2),
    predictRevenue: (spend) => (spend > 0 ? alpha * Math.pow(spend, beta) : 0),
    marginalRoasAt: (spend) => (spend > 0 ? alpha * beta * Math.pow(spend, beta - 1) : 0),
  };
}

const WASTE_NEGATIVE_TOKENS = [
  'free',
  'cheap',
  'cracked',
  'pirated',
  'pdf',
  'jobs',
  'job',
  'intern',
  'internship',
  'salary',
  'diy',
  'blocker',
  'login',
  'support',
  'delete',
  'wikipedia',
  'secondhand',
  'coupon',
] as const;

export function suggestNegativeKeyword(term: string): {
  text: string;
  matchType: 'EXACT' | 'PHRASE' | 'BROAD';
} {
  const lower = term.toLowerCase();
  for (const token of WASTE_NEGATIVE_TOKENS) {
    if (lower.includes(token)) {
      return { text: token, matchType: 'PHRASE' };
    }
  }
  return { text: term, matchType: 'EXACT' };
}

export function computeCpmMicros(costMicros: bigint, impressions: number): bigint {
  if (impressions <= 0) return 0n;
  const denom = BigInt(Math.max(1, Math.round(impressions)));
  return (costMicros * 1_000n) / denom;
}

export function computeAovMicros(revenueMicros: bigint, orderCount: number): bigint {
  if (orderCount <= 0) return 0n;
  return revenueMicros / BigInt(orderCount);
}

export function computeGrossProfitMicros(
  recognizedRevenueMicros: bigint,
  cogsMicros: bigint,
  shippingCostMicros: bigint,
  paymentFeeMicros: bigint,
): bigint {
  return recognizedRevenueMicros - cogsMicros - shippingCostMicros - paymentFeeMicros;
}

export function computeNetProfitMicros(grossProfitMicros: bigint, adSpendMicros: bigint): bigint {
  return grossProfitMicros - adSpendMicros;
}

export function computeMarginPct(profitMicros: bigint, revenueMicros: bigint): number {
  if (revenueMicros <= 0n) return 0;
  return roundTo((Number(profitMicros) / Number(revenueMicros)) * 100, 2);
}

export function computePoas(grossProfitMicros: bigint, adSpendMicros: bigint): number {
  if (adSpendMicros <= 0n) return 0;
  return roundTo(Number(grossProfitMicros) / Number(adSpendMicros), 2);
}

export function convertMicrosFx(amountMicros: bigint, rateMicros: bigint): bigint {
  if (amountMicros === 0n || rateMicros === 1_000_000n) return amountMicros;
  return (amountMicros * rateMicros) / 1_000_000n;
}

export function compareBigIntDesc(a: bigint, b: bigint): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

export function computeBreakEvenRoas(grossMarginPct: number): number | null {
  if (!Number.isFinite(grossMarginPct) || grossMarginPct <= 0) return null;
  return roundTo(100 / grossMarginPct, 2);
}

export function computeBreakEvenCpaMicros(aovMicros: bigint, grossMarginPct: number): bigint {
  if (aovMicros <= 0n || !Number.isFinite(grossMarginPct) || grossMarginPct <= 0) {
    return 0n;
  }
  return (aovMicros * BigInt(Math.round(grossMarginPct * 100))) / 10_000n;
}

export function applyVatMicros(spendMicros: bigint, vatTaxPct: number): bigint {
  if (spendMicros <= 0n) return 0n;
  const safeVat = Number.isFinite(vatTaxPct) ? Math.max(0, vatTaxPct) : 0;
  return (spendMicros * BigInt(10_000 + Math.round(safeVat * 100))) / 10_000n;
}

export function computeMovingAverages(
  series: readonly number[],
  windows: readonly number[],
): Record<number, number> {
  const result: Record<number, number> = {};
  for (const w of windows) {
    if (w <= 0 || series.length === 0) {
      result[w] = 0;
      continue;
    }
    const slice = series.slice(-w);
    const sum = slice.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
    result[w] = sum / slice.length;
  }
  return result;
}

export function computeZScore(
  current: number,
  baseline: readonly number[],
): { mean: number; stdDev: number; zScore: number } | null {
  if (baseline.length < 7 || !Number.isFinite(current)) return null;
  const n = baseline.length;
  const mean = baseline.reduce((acc, v) => acc + v, 0) / n;
  let varianceSum = 0;
  for (const v of baseline) {
    const diff = v - mean;
    varianceSum += diff * diff;
  }
  const stdDev = Math.sqrt(varianceSum / n);
  if (!Number.isFinite(stdDev) || stdDev <= 1e-9) return null;
  return {
    mean: roundTo(mean, 4),
    stdDev: roundTo(stdDev, 4),
    zScore: roundTo((current - mean) / stdDev, 4),
  };
}

export function classifySampleConfidence(
  clicks: number,
  validOrders: number,
): SampleConfidence {
  if (clicks < 30) return 'INSUFFICIENT';
  if (clicks < 100 || validOrders < 3) return 'LOW';
  if (validOrders < 10) return 'MEDIUM';
  return 'HIGH';
}
