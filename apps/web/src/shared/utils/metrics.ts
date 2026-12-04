export type MetricPolarity = 'higher_is_better' | 'lower_is_better' | 'neutral';

export type MetricKey =
  | 'costMicros'
  | 'impressions'
  | 'clicks'
  | 'ctr'
  | 'cpcMicros'
  | 'cpmMicros'
  | 'conversions'
  | 'conversionValueMicros'
  | 'roas'
  | 'cpaMicros'
  | 'mer'
  | 'poas'
  | 'ncacMicros'
  | 'aovMicros'
  | 'grossProfitMicros'
  | 'netProfitMicros'
  | 'grossMarginPct'
  | 'netMarginPct'
  | 'impressionShare'
  | 'frequency'
  | 'qualityScore';

export interface MetricDefinition {
  key: MetricKey;
  label: string;
  shortLabel: string;
  description: string;
  polarity: MetricPolarity;
  isMoney?: boolean;
}

export const METRIC_META: Record<MetricKey, MetricDefinition> = {
  costMicros: {
    key: 'costMicros',
    label: 'Ad Spend',
    shortLabel: 'Spend',
    description: 'Total media cost accrued over the selected period.',
    polarity: 'lower_is_better',
    isMoney: true,
  },
  impressions: {
    key: 'impressions',
    label: 'Impressions',
    shortLabel: 'Impr.',
    description: 'Total times your ads were shown across placements.',
    polarity: 'higher_is_better',
  },
  clicks: {
    key: 'clicks',
    label: 'Clicks',
    shortLabel: 'Clicks',
    description: 'Total ad clicks recorded by the ad platforms.',
    polarity: 'higher_is_better',
  },
  ctr: {
    key: 'ctr',
    label: 'Click-Through Rate',
    shortLabel: 'CTR',
    description: 'Ratio of clicks to impressions (clicks / impressions).',
    polarity: 'higher_is_better',
  },
  cpcMicros: {
    key: 'cpcMicros',
    label: 'Cost Per Click',
    shortLabel: 'CPC',
    description: 'Average cost paid for each click.',
    polarity: 'lower_is_better',
    isMoney: true,
  },
  cpmMicros: {
    key: 'cpmMicros',
    label: 'Cost Per Mille',
    shortLabel: 'CPM',
    description: 'Cost per 1,000 ad impressions (cost * 1,000 / impressions).',
    polarity: 'lower_is_better',
    isMoney: true,
  },
  conversions: {
    key: 'conversions',
    label: 'Conversions',
    shortLabel: 'Conv.',
    description: 'Platform-reported conversion events attributed to ads.',
    polarity: 'higher_is_better',
  },
  conversionValueMicros: {
    key: 'conversionValueMicros',
    label: 'Conversion Value',
    shortLabel: 'Conv. Value',
    description: 'Total revenue/value reported by ad platforms.',
    polarity: 'higher_is_better',
    isMoney: true,
  },
  roas: {
    key: 'roas',
    label: 'Return on Ad Spend',
    shortLabel: 'ROAS',
    description: 'Conversion value divided by ad spend.',
    polarity: 'higher_is_better',
  },
  cpaMicros: {
    key: 'cpaMicros',
    label: 'Cost Per Acquisition',
    shortLabel: 'CPA',
    description: 'Average ad spend per reported conversion.',
    polarity: 'lower_is_better',
    isMoney: true,
  },
  mer: {
    key: 'mer',
    label: 'Marketing Efficiency Ratio',
    shortLabel: 'MER',
    description: 'Blended total business revenue divided by total ad spend.',
    polarity: 'higher_is_better',
  },
  poas: {
    key: 'poas',
    label: 'Profit on Ad Spend',
    shortLabel: 'POAS',
    description: 'Gross profit (after COGS, shipping, and fees) divided by total ad spend.',
    polarity: 'higher_is_better',
  },
  ncacMicros: {
    key: 'ncacMicros',
    label: 'New Customer CAC',
    shortLabel: 'nCAC',
    description: 'Total blended ad spend per newly acquired customer.',
    polarity: 'lower_is_better',
    isMoney: true,
  },
  aovMicros: {
    key: 'aovMicros',
    label: 'Average Order Value',
    shortLabel: 'AOV',
    description: 'Recognized net revenue divided by completed and processing orders.',
    polarity: 'higher_is_better',
    isMoney: true,
  },
  grossProfitMicros: {
    key: 'grossProfitMicros',
    label: 'Gross Profit',
    shortLabel: 'Gross Profit',
    description: 'Recognized net order revenue minus COGS, shipping costs, and payment fees.',
    polarity: 'higher_is_better',
    isMoney: true,
  },
  netProfitMicros: {
    key: 'netProfitMicros',
    label: 'Net Profit (After Ads)',
    shortLabel: 'Net Profit',
    description: 'Gross profit minus total advertising spend across platforms.',
    polarity: 'higher_is_better',
    isMoney: true,
  },
  grossMarginPct: {
    key: 'grossMarginPct',
    label: 'Gross Margin',
    shortLabel: 'Gross Margin %',
    description: 'Gross profit as a percentage of recognized net order revenue.',
    polarity: 'higher_is_better',
  },
  netMarginPct: {
    key: 'netMarginPct',
    label: 'Net Margin',
    shortLabel: 'Net Margin %',
    description: 'Net profit (after ad spend) as a percentage of recognized net revenue.',
    polarity: 'higher_is_better',
  },
  impressionShare: {
    key: 'impressionShare',
    label: 'Impression Share',
    shortLabel: 'Impr. Share',
    description: 'Percentage of eligible auctions where your Google ad appeared.',
    polarity: 'higher_is_better',
  },
  frequency: {
    key: 'frequency',
    label: 'Frequency',
    shortLabel: 'Freq.',
    description: 'Average number of times each person saw your Meta ad.',
    polarity: 'neutral',
  },
  qualityScore: {
    key: 'qualityScore',
    label: 'Quality Score',
    shortLabel: 'QS',
    description: 'Google 1-10 keyword diagnostic combining CTR, ad relevance, and landing page.',
    polarity: 'higher_is_better',
  },
};
