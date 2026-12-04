import type { BreakdownQueryType, Platform } from '@adpilot/shared';

export type ChannelTabId =
  | 'campaigns'
  | 'search-terms'
  | 'quality-score'
  | 'auction-insights'
  | 'creatives'
  | 'creative-fatigue'
  | 'breakdowns'
  | 'assets';

export interface PlatformConfig {
  id: Platform;
  slug: 'google' | 'meta';
  label: string;
  shortLabel: string;
  color: string;
  badgeClassName: string;
  adGroupLabel: string;
  adGroupPluralLabel: string;
  supportsKeywords: boolean;
  supportedTabs: Array<{ id: ChannelTabId; label: string }>;
  supportedBreakdowns: Array<{ type: BreakdownQueryType; label: string }>;
}

/**
 * Open/Closed platform registry: UI components read capabilities and labels
 * from here rather than branching on platform literals.
 */
export const PLATFORM_REGISTRY: Record<Platform, PlatformConfig> = {
  GOOGLE: {
    id: 'GOOGLE',
    slug: 'google',
    label: 'Google Ads',
    shortLabel: 'Google',
    color: '#4285F4',
    badgeClassName:
      'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400',
    adGroupLabel: 'Ad Group',
    adGroupPluralLabel: 'Ad Groups',
    supportsKeywords: true,
    supportedTabs: [
      { id: 'campaigns', label: 'Campaigns' },
      { id: 'search-terms', label: 'Search Terms' },
      { id: 'quality-score', label: 'Quality Score' },
      { id: 'auction-insights', label: 'Auction Insights' },
      { id: 'breakdowns', label: 'Breakdowns' },
      { id: 'assets', label: 'Assets & Tracking' },
    ],
    supportedBreakdowns: [
      { type: 'device', label: 'Device' },
      { type: 'hour_x_day', label: 'Hour × Day' },
      { type: 'day_of_week', label: 'Day of Week' },
      { type: 'hour_of_day', label: 'Hour of Day' },
      { type: 'network', label: 'Network' },
      { type: 'country', label: 'Country' },
      { type: 'region', label: 'Region' },
    ],
  },
  META: {
    id: 'META',
    slug: 'meta',
    label: 'Meta Ads',
    shortLabel: 'Meta',
    color: '#A855F7',
    badgeClassName:
      'border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-400',
    adGroupLabel: 'Ad Set',
    adGroupPluralLabel: 'Ad Sets',
    supportsKeywords: false,
    supportedTabs: [
      { id: 'campaigns', label: 'Campaigns' },
      { id: 'creatives', label: 'Creatives' },
      { id: 'creative-fatigue', label: 'Creative Fatigue' },
      { id: 'breakdowns', label: 'Breakdowns' },
      { id: 'assets', label: 'Assets & Tracking' },
    ],
    supportedBreakdowns: [
      { type: 'placement', label: 'Placement' },
      { type: 'age_gender', label: 'Age & Gender' },
      { type: 'country', label: 'Country' },
      { type: 'region', label: 'Region' },
      { type: 'device', label: 'Device' },
      { type: 'hour_x_day', label: 'Hour × Day' },
      { type: 'day_of_week', label: 'Day of Week' },
      { type: 'hour_of_day', label: 'Hour of Day' },
    ],
  },
};

export const PLATFORM_LIST: PlatformConfig[] = [
  PLATFORM_REGISTRY.GOOGLE,
  PLATFORM_REGISTRY.META,
];

export function getPlatformConfig(platform: Platform): PlatformConfig {
  return PLATFORM_REGISTRY[platform];
}

export function platformFromSlug(slug: string): PlatformConfig | null {
  const normalized = slug.toLowerCase();
  return PLATFORM_LIST.find((p) => p.slug === normalized) ?? null;
}
