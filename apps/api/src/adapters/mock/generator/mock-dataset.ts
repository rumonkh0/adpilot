import {
  AccountStructure,
  AnnotationDomain,
  AuctionInsightRow,
  BreakdownRow,
  CustomerDomain,
  MetricRow,
  OrderDomain,
  ProductDomain,
  SearchTermRow,
} from '../../../domain';
import { generateBusinessData } from './business.generator';
import { generateDateRange } from './date-utils';
import { generateMetrics } from './metrics.generator';
import {
  DEFAULT_MOCK_DAYS,
  DEFAULT_MOCK_END_DATE,
  DEFAULT_MOCK_SEED,
} from './planted-stories';
import { SeededRng } from './prng';
import { generateStructures } from './structure.generator';

export interface MockDataset {
  readonly seed: number;
  readonly endDate: string;
  readonly dates: readonly string[];
  readonly googleStructure: AccountStructure;
  readonly metaStructure: AccountStructure;
  readonly googleMetrics: MetricRow[];
  readonly metaMetrics: MetricRow[];
  readonly googleBreakdowns: BreakdownRow[];
  readonly metaBreakdowns: BreakdownRow[];
  readonly googleSearchTerms: SearchTermRow[];
  readonly googleAuctionInsights: AuctionInsightRow[];
  readonly customers: CustomerDomain[];
  readonly orders: OrderDomain[];
  readonly products: ProductDomain[];
  readonly annotations: AnnotationDomain[];
}

export function resolveDefaultDemoEndDate(): string {
  if (process.env['JEST_WORKER_ID'] || process.env['NODE_ENV'] === 'test') {
    return DEFAULT_MOCK_END_DATE;
  }
  const now = new Date();
  now.setUTCDate(now.getUTCDate() - 1);
  const yesterday = now.toISOString().slice(0, 10);
  return yesterday > DEFAULT_MOCK_END_DATE ? yesterday : DEFAULT_MOCK_END_DATE;
}

const datasetCache = new Map<string, MockDataset>();

export function generateMockDataset(
  seed = DEFAULT_MOCK_SEED,
  endDate = DEFAULT_MOCK_END_DATE,
  totalDays = DEFAULT_MOCK_DAYS,
): MockDataset {
  const rng = new SeededRng(seed);
  const dates = generateDateRange(endDate, totalDays);
  const structures = generateStructures(rng);
  const metrics = generateMetrics(
    dates,
    structures.google,
    structures.meta,
    structures.campaignProfiles,
    rng,
  );
  const business = generateBusinessData(dates, rng);

  return {
    seed,
    endDate,
    dates,
    googleStructure: structures.google,
    metaStructure: structures.meta,
    googleMetrics: metrics.googleMetrics,
    metaMetrics: metrics.metaMetrics,
    googleBreakdowns: metrics.googleBreakdowns,
    metaBreakdowns: metrics.metaBreakdowns,
    googleSearchTerms: metrics.googleSearchTerms,
    googleAuctionInsights: metrics.googleAuctionInsights,
    customers: business.customers,
    orders: business.orders,
    products: business.products,
    annotations: business.annotations,
  };
}

export function getCachedMockDataset(
  seed = DEFAULT_MOCK_SEED,
  endDate = resolveDefaultDemoEndDate(),
  totalDays = DEFAULT_MOCK_DAYS,
): MockDataset {
  const key = `${seed}:${endDate}:${totalDays}`;
  let cached = datasetCache.get(key);
  if (!cached) {
    cached = generateMockDataset(seed, endDate, totalDays);
    datasetCache.set(key, cached);
  }
  return cached;
}
