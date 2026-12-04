import {
  AccountStructure,
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  CampaignDomain,
  CreativeDomain,
  KeywordDomain,
  NegativeKeywordDomain,
} from '../../../domain';
import { MOCK_ACCOUNTS, PLANTED_STORIES } from './planted-stories';
import { SeededRng } from './prng';

export interface CampaignProfile {
  readonly externalId: string;
  readonly baseDailySpendUsd: number;
  readonly baseCtr: number;
  readonly baseCpcUsd: number;
  readonly baseRoas: number;
  /** Diminishing returns exponent beta in (0.55..0.88): revenue ~ alpha * spend^beta */
  readonly diminishingExponent: number;
}

export interface GeneratedStructures {
  readonly google: AccountStructure;
  readonly meta: AccountStructure;
  readonly campaignProfiles: Map<string, CampaignProfile>;
}

const GOOGLE_CAMPAIGN_SEEDS: ReadonlyArray<{
  id: string;
  name: string;
  objective: string;
  channelType: string;
  biddingStrategy: string;
  dailyBudgetUsd: number;
  baseDailySpendUsd: number;
  baseCtr: number;
  baseCpcUsd: number;
  baseRoas: number;
  beta: number;
}> = [
  {
    id: PLANTED_STORIES.BUDGET_LIMITED_CAMPAIGN_EXTERNAL_ID,
    name: PLANTED_STORIES.BUDGET_LIMITED_CAMPAIGN_NAME,
    objective: 'SALES',
    channelType: 'SEARCH',
    biddingStrategy: 'MAXIMIZE_CONVERSIONS',
    dailyBudgetUsd: 75,
    baseDailySpendUsd: 73,
    baseCtr: 0.068,
    baseCpcUsd: 0.42,
    baseRoas: 6.1,
    beta: 0.84,
  },
  {
    id: 'google-cmp-02',
    name: 'Non-Brand - High Intent Search',
    objective: 'SALES',
    channelType: 'SEARCH',
    biddingStrategy: 'TARGET_ROAS',
    dailyBudgetUsd: 110,
    baseDailySpendUsd: 92,
    baseCtr: 0.036,
    baseCpcUsd: 0.85,
    baseRoas: 3.8,
    beta: 0.74,
  },
  {
    id: 'google-cmp-03',
    name: 'Competitor - Search',
    objective: 'SALES',
    channelType: 'SEARCH',
    biddingStrategy: 'MAXIMIZE_CLICKS',
    dailyBudgetUsd: 65,
    baseDailySpendUsd: 54,
    baseCtr: 0.025,
    baseCpcUsd: 1.15,
    baseRoas: 2.3,
    beta: 0.65,
  },
  {
    id: 'google-cmp-04',
    name: 'Shopping - Core Catalog',
    objective: 'SALES',
    channelType: 'SHOPPING',
    biddingStrategy: 'TARGET_ROAS',
    dailyBudgetUsd: 120,
    baseDailySpendUsd: 98,
    baseCtr: 0.029,
    baseCpcUsd: 0.58,
    baseRoas: 4.5,
    beta: 0.78,
  },
  {
    id: 'google-cmp-05',
    name: 'Performance Max - All Products',
    objective: 'SALES',
    channelType: 'PERFORMANCE_MAX',
    biddingStrategy: 'MAXIMIZE_CONVERSION_VALUE',
    dailyBudgetUsd: 140,
    baseDailySpendUsd: 118,
    baseCtr: 0.022,
    baseCpcUsd: 0.62,
    baseRoas: 4.1,
    beta: 0.76,
  },
  {
    id: 'google-cmp-06',
    name: 'Remarketing - Display',
    objective: 'SALES',
    channelType: 'DISPLAY',
    biddingStrategy: 'TARGET_CPA',
    dailyBudgetUsd: 45,
    baseDailySpendUsd: 34,
    baseCtr: 0.011,
    baseCpcUsd: 0.35,
    baseRoas: 3.4,
    beta: 0.7,
  },
  {
    id: 'google-cmp-07',
    name: 'YouTube - Product Demo',
    objective: 'AWARENESS',
    channelType: 'VIDEO',
    biddingStrategy: 'MAXIMIZE_CONVERSIONS',
    dailyBudgetUsd: 60,
    baseDailySpendUsd: 48,
    baseCtr: 0.014,
    baseCpcUsd: 0.45,
    baseRoas: 1.9,
    beta: 0.62,
  },
  {
    id: 'google-cmp-08',
    name: 'Seasonal - Winter Collection',
    objective: 'SALES',
    channelType: 'SEARCH',
    biddingStrategy: 'TARGET_ROAS',
    dailyBudgetUsd: 80,
    baseDailySpendUsd: 64,
    baseCtr: 0.041,
    baseCpcUsd: 0.68,
    baseRoas: 4.3,
    beta: 0.77,
  },
];

const META_CAMPAIGN_SEEDS: ReadonlyArray<{
  id: string;
  name: string;
  objective: string;
  dailyBudgetUsd: number;
  baseDailySpendUsd: number;
  baseCtr: number;
  baseCpcUsd: number;
  baseRoas: number;
  beta: number;
}> = [
  {
    id: PLANTED_STORIES.FATIGUED_CAMPAIGN_EXTERNAL_ID,
    name: 'Prospecting - Reels',
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 95,
    baseDailySpendUsd: 84,
    baseCtr: 0.019,
    baseCpcUsd: 0.72,
    baseRoas: 2.1,
    beta: 0.6,
  },
  {
    id: 'meta-cmp-02',
    name: 'Retargeting - Dynamic Product Ads',
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 70,
    baseDailySpendUsd: 58,
    baseCtr: 0.031,
    baseCpcUsd: 0.51,
    baseRoas: 5.4,
    beta: 0.72,
  },
  {
    id: 'meta-cmp-03',
    name: 'Lookalike 1% - Purchasers',
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 90,
    baseDailySpendUsd: 76,
    baseCtr: 0.023,
    baseCpcUsd: 0.65,
    baseRoas: 3.7,
    beta: 0.74,
  },
  {
    id: 'meta-cmp-04',
    name: 'Broad - Advantage+ Shopping',
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 130,
    baseDailySpendUsd: 108,
    baseCtr: 0.021,
    baseCpcUsd: 0.61,
    baseRoas: 3.9,
    beta: 0.76,
  },
  {
    id: PLANTED_STORIES.FALSE_WINNER_CAMPAIGN_EXTERNAL_ID,
    name: PLANTED_STORIES.FALSE_WINNER_CAMPAIGN_NAME,
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 120,
    baseDailySpendUsd: 102,
    baseCtr: 0.024,
    baseCpcUsd: 0.57,
    baseRoas: 4.35,
    beta: 0.71,
  },
  {
    id: 'meta-cmp-06',
    name: 'Leads - Instant Form B2B',
    objective: 'OUTCOME_LEADS',
    dailyBudgetUsd: 50,
    baseDailySpendUsd: 40,
    baseCtr: 0.018,
    baseCpcUsd: 0.88,
    baseRoas: 2.8,
    beta: 0.68,
  },
  {
    id: 'meta-cmp-07',
    name: 'Traffic - Editorial Blog',
    objective: 'OUTCOME_TRAFFIC',
    dailyBudgetUsd: 35,
    baseDailySpendUsd: 26,
    baseCtr: 0.027,
    baseCpcUsd: 0.29,
    baseRoas: 1.4,
    beta: 0.58,
  },
  {
    id: 'meta-cmp-08',
    name: 'Engagement - Video Testimonials',
    objective: 'OUTCOME_ENGAGEMENT',
    dailyBudgetUsd: 40,
    baseDailySpendUsd: 31,
    baseCtr: 0.016,
    baseCpcUsd: 0.48,
    baseRoas: 1.8,
    beta: 0.63,
  },
  {
    id: 'meta-cmp-09',
    name: 'Holiday - Seasonal Promo',
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 85,
    baseDailySpendUsd: 68,
    baseCtr: 0.025,
    baseCpcUsd: 0.59,
    baseRoas: 4.0,
    beta: 0.75,
  },
  {
    id: 'meta-cmp-10',
    name: 'Retention - VIP Customers',
    objective: 'OUTCOME_SALES',
    dailyBudgetUsd: 45,
    baseDailySpendUsd: 34,
    baseCtr: 0.034,
    baseCpcUsd: 0.44,
    baseRoas: 5.8,
    beta: 0.73,
  },
];

const KEYWORD_TEMPLATES = [
  'buy online store',
  'best winter jacket',
  'premium apparel shop',
  'fast delivery fashion',
  'brand official store',
  'winter sale discount',
  'shop quality clothing',
  'mens jacket online',
  'womens coat collection',
  'authentic brand gear',
];

const QS_COMPONENTS: ReadonlyArray<'BELOW_AVERAGE' | 'AVERAGE' | 'ABOVE_AVERAGE'> = [
  'BELOW_AVERAGE',
  'AVERAGE',
  'ABOVE_AVERAGE',
];

const META_RANKINGS = ['BELOW_AVERAGE_20', 'AVERAGE', 'ABOVE_AVERAGE'] as const;

export function generateStructures(rng: SeededRng): GeneratedStructures {
  const campaignProfiles = new Map<string, CampaignProfile>();

  // ─── GOOGLE STRUCTURE ───
  const googleAccount: AdAccountDomain = {
    platform: 'GOOGLE',
    externalId: MOCK_ACCOUNTS.GOOGLE_EXTERNAL_ID,
    name: 'Global Brand — Google Ads',
    currency: MOCK_ACCOUNTS.CURRENCY,
    timezone: MOCK_ACCOUNTS.TIMEZONE,
    status: 'ACTIVE',
    managerId: MOCK_ACCOUNTS.GOOGLE_MANAGER_ID,
  };

  const googleCampaigns: CampaignDomain[] = [];
  const googleAdGroups: AdGroupDomain[] = [];
  const googleCreatives: CreativeDomain[] = [];
  const googleAds: AdDomain[] = [];
  const googleKeywords: KeywordDomain[] = [];
  const googleNegatives: NegativeKeywordDomain[] = [
    {
      campaignExternalId: 'google-cmp-01',
      externalId: 'google-neg-01',
      text: 'jobs',
      matchType: 'PHRASE',
      source: 'manual',
    },
    {
      campaignExternalId: 'google-cmp-02',
      externalId: 'google-neg-02',
      text: 'torrent',
      matchType: 'EXACT',
      source: 'manual',
    },
  ];

  let googleCreativeIdx = 1;
  for (let ci = 0; ci < GOOGLE_CAMPAIGN_SEEDS.length; ci += 1) {
    const seed = GOOGLE_CAMPAIGN_SEEDS[ci]!;
    campaignProfiles.set(seed.id, {
      externalId: seed.id,
      baseDailySpendUsd: seed.baseDailySpendUsd,
      baseCtr: seed.baseCtr,
      baseCpcUsd: seed.baseCpcUsd,
      baseRoas: seed.baseRoas,
      diminishingExponent: seed.beta,
    });

    googleCampaigns.push({
      accountExternalId: googleAccount.externalId,
      platform: 'GOOGLE',
      externalId: seed.id,
      name: seed.name,
      objective: seed.objective,
      channelType: seed.channelType,
      status: 'ACTIVE',
      dailyBudgetMicros: BigInt(seed.dailyBudgetUsd) * 1_000_000n,
      biddingStrategy: seed.biddingStrategy,
      startDate: '2025-11-01',
      endDate: null,
      raw: { channelType: seed.channelType },
    });

    const adGroupCount = 2;
    for (let gi = 1; gi <= adGroupCount; gi += 1) {
      const adGroupId = `google-adg-${String(ci + 1).padStart(2, '0')}-${gi}`;
      googleAdGroups.push({
        campaignExternalId: seed.id,
        platform: 'GOOGLE',
        externalId: adGroupId,
        name: `${seed.name} — Group ${gi}`,
        status: 'ACTIVE',
        targeting: { geo: ['BD', 'US', 'GB', 'CA', 'AE'], languages: ['en', 'bn'] },
        dailyBudgetMicros: null,
        bidAmountMicros: BigInt(Math.round(seed.baseCpcUsd * 1_000_000)),
        learningStatus: null,
      });

      const creativeId = `google-cr-${String(googleCreativeIdx).padStart(2, '0')}`;
      googleCreativeIdx += 1;
      const creativeType =
        seed.channelType === 'PERFORMANCE_MAX'
          ? 'PMAX_ASSET_GROUP'
          : seed.channelType === 'VIDEO'
            ? 'YOUTUBE_VIDEO'
            : seed.channelType === 'DISPLAY'
              ? 'RESPONSIVE_DISPLAY'
              : 'RSA';

      googleCreatives.push({
        accountExternalId: googleAccount.externalId,
        platform: 'GOOGLE',
        externalId: creativeId,
        type: creativeType,
        name: `${seed.name} — RSA ${gi}`,
        headline: `${seed.name} Official`,
        body: 'Shop authentic products with fast nationwide delivery.',
        callToAction: 'SHOP_NOW',
        landingUrl: 'https://globalbrand.example.com/shop',
        mediaUrl: null,
        thumbnailUrl: null,
        assets: [
          { text: `${seed.name} Official`, pinned: 1, performanceLabel: 'BEST' },
          { text: 'Up to 35% Off Today', pinned: null, performanceLabel: 'GOOD' },
          { text: 'Free Express Shipping', pinned: null, performanceLabel: 'BEST' },
          { text: 'Limited Stock Available', pinned: null, performanceLabel: 'LOW' },
        ],
      });

      googleAds.push({
        adGroupExternalId: adGroupId,
        creativeExternalId: creativeId,
        platform: 'GOOGLE',
        externalId: `google-ad-${String(ci + 1).padStart(2, '0')}-${gi}-1`,
        name: `${seed.name} — Ad ${gi}`,
        status: 'ACTIVE',
        qualityRanking: null,
        engagementRanking: null,
        conversionRanking: null,
        disapprovalReason: null,
      });

      // Add keywords for Search campaigns
      if (seed.channelType === 'SEARCH') {
        for (let ki = 0; ki < 3; ki += 1) {
          const kwText = KEYWORD_TEMPLATES[(ci * 3 + gi + ki) % KEYWORD_TEMPLATES.length]!;
          const matchTypes: ReadonlyArray<'EXACT' | 'PHRASE' | 'BROAD'> = [
            'EXACT',
            'PHRASE',
            'BROAD',
          ];
          const qualityScore = ci === 0 ? rng.int(8, 10) : ki === 2 ? rng.int(3, 5) : rng.int(6, 8);
          googleKeywords.push({
            adGroupExternalId: adGroupId,
            externalId: `google-kw-${String(ci + 1).padStart(2, '0')}-${gi}-${ki + 1}`,
            text: `${kwText} ${gi === 1 ? 'pro' : 'deals'}`,
            matchType: matchTypes[ki % 3]!,
            status: 'ACTIVE',
            qualityScore,
            expectedCtr: qualityScore >= 8 ? 'ABOVE_AVERAGE' : qualityScore <= 4 ? 'BELOW_AVERAGE' : rng.pick(QS_COMPONENTS),
            adRelevance: qualityScore >= 7 ? 'ABOVE_AVERAGE' : rng.pick(QS_COMPONENTS),
            landingPageExperience: qualityScore <= 4 ? 'BELOW_AVERAGE' : rng.pick(QS_COMPONENTS),
            avgCpcMicros: BigInt(Math.round(seed.baseCpcUsd * rng.float(0.8, 1.25) * 1_000_000)),
          });
        }
      }
    }
  }

  // ─── META STRUCTURE ───
  const metaAccount: AdAccountDomain = {
    platform: 'META',
    externalId: MOCK_ACCOUNTS.META_EXTERNAL_ID,
    name: 'Global Brand — Meta Ads',
    currency: MOCK_ACCOUNTS.CURRENCY,
    timezone: MOCK_ACCOUNTS.TIMEZONE,
    status: 'ACTIVE',
    managerId: null,
  };

  const metaCampaigns: CampaignDomain[] = [];
  const metaAdGroups: AdGroupDomain[] = [];
  const metaCreatives: CreativeDomain[] = [];
  const metaAds: AdDomain[] = [];

  let metaCreativeIdx = 1;
  for (let ci = 0; ci < META_CAMPAIGN_SEEDS.length; ci += 1) {
    const seed = META_CAMPAIGN_SEEDS[ci]!;
    campaignProfiles.set(seed.id, {
      externalId: seed.id,
      baseDailySpendUsd: seed.baseDailySpendUsd,
      baseCtr: seed.baseCtr,
      baseCpcUsd: seed.baseCpcUsd,
      baseRoas: seed.baseRoas,
      diminishingExponent: seed.beta,
    });

    metaCampaigns.push({
      accountExternalId: metaAccount.externalId,
      platform: 'META',
      externalId: seed.id,
      name: seed.name,
      objective: seed.objective,
      channelType: 'SOCIAL',
      status: 'ACTIVE',
      dailyBudgetMicros: BigInt(seed.dailyBudgetUsd) * 1_000_000n,
      biddingStrategy: 'LOWEST_COST_WITHOUT_CAP',
      startDate: '2025-11-01',
      endDate: null,
      raw: { objective: seed.objective },
    });

    for (let gi = 1; gi <= 2; gi += 1) {
      const adGroupId = `meta-adg-${String(ci + 1).padStart(2, '0')}-${gi}`;
      metaAdGroups.push({
        campaignExternalId: seed.id,
        platform: 'META',
        externalId: adGroupId,
        name: `${seed.name} — Ad Set ${gi}`,
        status: 'ACTIVE',
        targeting: {
          ageMin: gi === 1 ? 25 : 18,
          ageMax: gi === 1 ? 44 : 54,
          genders: ['ALL'],
          geo: ['BD', 'US', 'GB', 'AE', 'CA'],
          placements: ['facebook_feed', 'instagram_reels', 'instagram_stories'],
        },
        dailyBudgetMicros: BigInt(Math.round(seed.dailyBudgetUsd / 2)) * 1_000_000n,
        bidAmountMicros: null,
        learningStatus: ci === 5 && gi === 2 ? 'LEARNING_LIMITED' : 'ACTIVE',
      });

      const isFatiguedTarget =
        seed.id === PLANTED_STORIES.FATIGUED_CAMPAIGN_EXTERNAL_ID && gi === 1;

      const creativeId = isFatiguedTarget
        ? PLANTED_STORIES.FATIGUED_CREATIVE_EXTERNAL_ID
        : `meta-cr-${String(metaCreativeIdx).padStart(2, '0')}`;
      metaCreativeIdx += 1;

      const creativeType = isFatiguedTarget
        ? 'VIDEO'
        : gi === 1
          ? 'VIDEO'
          : ci % 2 === 0
            ? 'CAROUSEL'
            : 'IMAGE';

      const creativeName = isFatiguedTarget
        ? PLANTED_STORIES.FATIGUED_CREATIVE_NAME
        : `${seed.name} — Creative ${gi}`;

      metaCreatives.push({
        accountExternalId: metaAccount.externalId,
        platform: 'META',
        externalId: creativeId,
        type: creativeType,
        name: creativeName,
        headline: isFatiguedTarget ? 'Summer Hook — Limited Drop' : `${seed.name} Offer`,
        body: 'Upgrade your everyday essentials with fast shipping.',
        callToAction: 'SHOP_NOW',
        landingUrl: 'https://globalbrand.example.com/collections/featured',
        mediaUrl: `https://cdn.globalbrand.example.com/media/${creativeId}.${creativeType === 'VIDEO' ? 'mp4' : 'jpg'}`,
        thumbnailUrl: `https://cdn.globalbrand.example.com/thumbs/${creativeId}.jpg`,
        assets: null,
      });

      const adId = isFatiguedTarget
        ? PLANTED_STORIES.FATIGUED_AD_EXTERNAL_ID
        : `meta-ad-${String(ci + 1).padStart(2, '0')}-${gi}-1`;

      metaAds.push({
        adGroupExternalId: adGroupId,
        creativeExternalId: creativeId,
        platform: 'META',
        externalId: adId,
        name: isFatiguedTarget ? PLANTED_STORIES.FATIGUED_CREATIVE_NAME : `${seed.name} — Ad ${gi}`,
        status: 'ACTIVE',
        qualityRanking: isFatiguedTarget ? 'BELOW_AVERAGE_20' : rng.pick(META_RANKINGS),
        engagementRanking: isFatiguedTarget ? 'BELOW_AVERAGE_20' : rng.pick(META_RANKINGS),
        conversionRanking: isFatiguedTarget ? 'AVERAGE' : rng.pick(META_RANKINGS),
        disapprovalReason: null,
      });
    }
  }

  return {
    google: {
      account: googleAccount,
      campaigns: googleCampaigns,
      adGroups: googleAdGroups,
      creatives: googleCreatives,
      ads: googleAds,
      keywords: googleKeywords,
      negativeKeywords: googleNegatives,
    },
    meta: {
      account: metaAccount,
      campaigns: metaCampaigns,
      adGroups: metaAdGroups,
      creatives: metaCreatives,
      ads: metaAds,
      keywords: [],
      negativeKeywords: [],
    },
    campaignProfiles,
  };
}
