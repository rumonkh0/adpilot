import {
  PlatformSchema,
  type AdScheduleWindow,
  type BiddingStrategyType,
  type DraftDetail,
  type DraftKind,
  type Platform,
} from '@adpilot/shared';
import { z } from 'zod';
import { microsToDecimalInput } from '@/shared/utils/format';
import { tryDecimalToMicrosString } from '@/shared/writes';

export const CreativeItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string().nullable(),
  type: z.string(),
  name: z.string(),
  headline: z.string().nullable(),
  body: z.string().nullable(),
  callToAction: z.string().nullable(),
  landingUrl: z.string().nullable(),
  mediaUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  assets: z.unknown().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const CreativesListResponseSchema = z.object({
  data: z.array(CreativeItemSchema),
  nextCursor: z.string().nullable(),
});

export type CreativeItem = z.infer<typeof CreativeItemSchema>;
export type CreativesListResponse = z.infer<typeof CreativesListResponseSchema>;

export interface KeywordInputRow {
  text: string;
  matchType: 'EXACT' | 'PHRASE' | 'BROAD';
}

export interface MetaTargetingEntity {
  id: string;
  name: string;
}

export interface MetaCarouselCard {
  headline: string;
  description: string;
  linkUrl: string;
  mediaRef: string;
  callToAction: string;
}

export type GoogleChannelType = 'SEARCH' | 'PERFORMANCE_MAX' | 'SHOPPING' | 'DISPLAY' | 'VIDEO';
export type MetaCreativeFormat = 'IMAGE' | 'VIDEO' | 'CAROUSEL' | 'DYNAMIC_CATALOG';

export interface GoogleAdDraft {
  id: string;
  name: string;
  selectedCreativeId: string;
  headlines: string[];
  longHeadline: string;
  descriptions: string[];
  businessName: string;
  finalUrl: string;
  marketingImageAssetIds: string[];
  squareMarketingImageAssetIds: string[];
  logoAssetIds: string[];
  youtubeVideoUrl: string;
}

export interface GoogleAdGroupDraft {
  id: string;
  name: string;
  bidAmount: string;
  keywords: KeywordInputRow[];
  negativeKeywords: KeywordInputRow[];
  searchThemes: string[];
  ads: GoogleAdDraft[];
}

export interface MetaAdDraft {
  id: string;
  name: string;
  selectedCreativeId: string;
  creativeType: MetaCreativeFormat;
  primaryText: string;
  headline: string;
  callToAction: string;
  linkUrl: string;
  mediaRef: string;
  carouselCards: MetaCarouselCard[];
  productSetId: string;
}

export interface MetaAdSetDraft {
  id: string;
  name: string;
  budgetKind: 'DAILY' | 'LIFETIME';
  budgetAmount: string;
  optimizationGoal: string;
  billingEvent: string;
  pixelId: string;
  conversionEvent: string;
  productSetId: string;
  bidAmount: string;
  ageMin: number;
  ageMax: number;
  genders: string[];
  geoTargets: string[];
  interests: MetaTargetingEntity[];
  behaviors: MetaTargetingEntity[];
  customAudienceIds: string[];
  placements: string[];
  ads: MetaAdDraft[];
}

export interface BuilderState {
  accountId: string;
  platform: Platform;
  currency: string;
  kind: DraftKind;
  parentCampaignId: string;
  parentAdGroupId: string;
  name: string;
  objective: string;
  specialAdCategories: string[];
  metaAdvantagePlusShopping: boolean;
  metaCatalogId: string;
  metaAdSetBudgetMode: 'CBO' | 'ABO';
  metaPageId: string;
  googleChannelType: GoogleChannelType;
  googleMerchantId: string;
  googleSalesCountry: string;
  budgetKind: 'DAILY' | 'LIFETIME';
  budgetAmount: string;
  endDate: string;
  biddingStrategy: BiddingStrategyType;
  targetCpa: string;
  targetRoas: string;
  adSchedule: AdScheduleWindow[];
  geoTargets: string[];
  languages: string[];
  activeGroupIndex: number;
  activeAdIndex: number;
  googleAdGroups: GoogleAdGroupDraft[];
  metaAdSets: MetaAdSetDraft[];
}

let draftSeq = 0;

export function nextLocalDraftKey(prefix: string): string {
  draftSeq += 1;
  return `${prefix}-${draftSeq}`;
}

export function createDefaultGoogleAd(index = 1): GoogleAdDraft {
  return {
    id: nextLocalDraftKey('gad'),
    name: `Primary Ad ${index}`,
    selectedCreativeId: '',
    headlines: [
      'Official Global Brand Store',
      'Shop Genuine Electronics',
      'Fast Nationwide Delivery',
    ],
    longHeadline: 'Official Global Brand Electronics With Warranty',
    descriptions: [
      'Explore official electronics, laptops, and accessories with full warranty.',
      'Order online today from Global Brand with reliable customer support.',
    ],
    businessName: 'Global Brand',
    finalUrl: 'https://www.globalbrand.com.bd/',
    marketingImageAssetIds: [],
    squareMarketingImageAssetIds: [],
    logoAssetIds: [],
    youtubeVideoUrl: '',
  };
}

export function createDefaultGoogleAdGroup(index = 1): GoogleAdGroupDraft {
  return {
    id: nextLocalDraftKey('gag'),
    name: index === 1 ? 'Core Search Ad Group' : `Ad Group ${index}`,
    bidAmount: '0.50',
    keywords: [{ text: 'global brand electronics', matchType: 'PHRASE' }],
    negativeKeywords: [{ text: 'free', matchType: 'PHRASE' }],
    searchThemes: [],
    ads: [createDefaultGoogleAd(1)],
  };
}

export function createDefaultMetaAd(index = 1): MetaAdDraft {
  return {
    id: nextLocalDraftKey('mad'),
    name: `Primary Ad v${index}`,
    selectedCreativeId: '',
    creativeType: 'IMAGE',
    primaryText: 'Discover official electronics and seasonal offers from Global Brand.',
    headline: 'Shop Official Tech Deals',
    callToAction: 'SHOP_NOW',
    linkUrl: 'https://www.globalbrand.com.bd/',
    mediaRef: '',
    carouselCards: [
      {
        headline: 'Tech Deal 1',
        description: 'Official warranty',
        linkUrl: 'https://www.globalbrand.com.bd/',
        mediaRef: '',
        callToAction: 'SHOP_NOW',
      },
      {
        headline: 'Tech Deal 2',
        description: 'Fast nationwide shipping',
        linkUrl: 'https://www.globalbrand.com.bd/',
        mediaRef: '',
        callToAction: 'SHOP_NOW',
      },
    ],
    productSetId: '',
  };
}

export function createDefaultMetaAdSet(index = 1): MetaAdSetDraft {
  return {
    id: nextLocalDraftKey('mas'),
    name: index === 1 ? 'Prospecting Ad Set' : `Ad Set ${index}`,
    budgetKind: 'DAILY',
    budgetAmount: '25.00',
    optimizationGoal: 'OFFSITE_CONVERSIONS',
    billingEvent: 'IMPRESSIONS',
    pixelId: '',
    conversionEvent: 'PURCHASE',
    productSetId: '',
    bidAmount: '',
    ageMin: 20,
    ageMax: 45,
    genders: ['ALL'],
    geoTargets: ['BD'],
    interests: [],
    behaviors: [],
    customAudienceIds: [],
    placements: ['facebook_feed', 'instagram_reels'],
    ads: [createDefaultMetaAd(1)],
  };
}

export function createInitialBuilderState(params: {
  accountId: string;
  platform: Platform;
  currency: string;
  kind?: DraftKind;
}): BuilderState {
  const isGoogle = params.platform === 'GOOGLE';
  return {
    accountId: params.accountId,
    platform: params.platform,
    currency: params.currency,
    kind: params.kind ?? 'CAMPAIGN',
    parentCampaignId: '',
    parentAdGroupId: '',
    name: '',
    objective: isGoogle ? '' : 'OUTCOME_SALES',
    specialAdCategories: [],
    metaAdvantagePlusShopping: false,
    metaCatalogId: '',
    metaAdSetBudgetMode: 'CBO',
    metaPageId: '',
    googleChannelType: 'SEARCH',
    googleMerchantId: '',
    googleSalesCountry: 'BD',
    budgetKind: 'DAILY',
    budgetAmount: '25.00',
    endDate: '',
    biddingStrategy: isGoogle ? 'MAXIMIZE_CONVERSIONS' : 'LOWEST_COST_WITHOUT_CAP',
    targetCpa: '',
    targetRoas: '',
    adSchedule: [],
    geoTargets: ['BD'],
    languages: ['en'],
    activeGroupIndex: 0,
    activeAdIndex: 0,
    googleAdGroups: [createDefaultGoogleAdGroup(1)],
    metaAdSets: [createDefaultMetaAdSet(1)],
  };
}

function asRecord(val: unknown): Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function str(obj: Record<string, unknown>, key: string, fallback = ''): string {
  const v = obj[key];
  return typeof v === 'string' ? v : fallback;
}

function strArr(obj: Record<string, unknown>, key: string, fallback: string[]): string[] {
  const v = obj[key];
  return Array.isArray(v)
    ? v.filter((item): item is string => typeof item === 'string')
    : fallback;
}

function parseTargetingEntities(raw: unknown): MetaTargetingEntity[] {
  if (!Array.isArray(raw)) return [];
  const result: MetaTargetingEntity[] = [];
  for (const item of raw) {
    if (typeof item === 'object' && item !== null) {
      const obj = item as Record<string, unknown>;
      const id = str(obj, 'id');
      const name = str(obj, 'name', id);
      if (id || name) {
        result.push({ id: id || name, name: name || id });
      }
    } else if (typeof item === 'string' && item.trim().length > 0) {
      const trimmed = item.trim();
      result.push({ id: trimmed, name: trimmed });
    }
  }
  return result;
}

function parseKeywords(raw: unknown): KeywordInputRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(asRecord)
    .filter((k) => str(k, 'text'))
    .map((k) => ({
      text: str(k, 'text'),
      matchType: str(k, 'matchType', 'PHRASE') as KeywordInputRow['matchType'],
    }));
}

function parsePositiveDecimalRatio(input: string): number | undefined {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,4})?$/.test(trimmed)) return undefined;
  const val = Number(trimmed);
  return val > 0 ? val : undefined;
}

function toMetaBidStrategy(strategy: BiddingStrategyType, hasBidCap: boolean): string {
  if (strategy === 'COST_CAP') return 'COST_CAP';
  if (
    strategy === 'LOWEST_COST_WITH_BID_CAP' ||
    (hasBidCap && strategy === 'LOWEST_COST_WITHOUT_CAP')
  ) {
    return 'LOWEST_COST_WITH_BID_CAP';
  }
  return 'LOWEST_COST_WITHOUT_CAP';
}

function fromMetaBidStrategy(raw: string): BiddingStrategyType {
  if (raw === 'COST_CAP') return 'COST_CAP';
  if (raw === 'LOWEST_COST_WITH_BID_CAP') return 'LOWEST_COST_WITH_BID_CAP';
  return 'LOWEST_COST_WITHOUT_CAP';
}

function hydrateGoogleAd(rawAd: Record<string, unknown>, idx: number, fallbackUrl: string): GoogleAdDraft {
  const def = createDefaultGoogleAd(idx + 1);
  return {
    ...def,
    name: str(rawAd, 'name', def.name),
    selectedCreativeId: str(rawAd, 'creativeId'),
    headlines: strArr(rawAd, 'headlines', def.headlines),
    longHeadline: str(rawAd, 'longHeadline', def.longHeadline),
    descriptions: strArr(rawAd, 'descriptions', def.descriptions),
    businessName: str(rawAd, 'businessName', def.businessName),
    finalUrl: str(rawAd, 'finalUrl', fallbackUrl || def.finalUrl),
    marketingImageAssetIds: strArr(rawAd, 'marketingImageAssetIds', []),
    squareMarketingImageAssetIds: strArr(rawAd, 'squareMarketingImageAssetIds', []),
    logoAssetIds: strArr(rawAd, 'logoAssetIds', []),
    youtubeVideoUrl: str(rawAd, 'youtubeVideoUrl'),
  };
}

function hydrateMetaAd(
  rawAd: Record<string, unknown>,
  idx: number,
  fallbackProductSetId: string,
): MetaAdDraft {
  const def = createDefaultMetaAd(idx + 1);
  const cr = asRecord(rawAd['creative']);
  const crType = str(cr, 'type', def.creativeType) as MetaCreativeFormat;
  const cards = Array.isArray(cr['cards'])
    ? cr['cards'].map(asRecord).map((card) => ({
        headline: str(card, 'headline', str(card, 'name')),
        description: str(card, 'description'),
        linkUrl: str(card, 'linkUrl', str(card, 'link', def.linkUrl)),
        mediaRef: str(card, 'mediaRef', str(card, 'image_hash', str(card, 'picture'))),
        callToAction: str(card, 'callToAction', def.callToAction),
      }))
    : def.carouselCards;

  return {
    ...def,
    name: str(rawAd, 'name', def.name),
    selectedCreativeId: str(rawAd, 'creativeId'),
    creativeType: Object.keys(cr).length > 0 ? crType : def.creativeType,
    primaryText: str(cr, 'primaryText', def.primaryText),
    headline: str(cr, 'headline', def.headline),
    callToAction: str(cr, 'callToAction', def.callToAction),
    linkUrl: str(cr, 'linkUrl', def.linkUrl),
    mediaRef: str(cr, 'mediaRef', def.mediaRef),
    carouselCards: cards.length > 0 ? cards : def.carouselCards,
    productSetId: str(cr, 'productSetId', fallbackProductSetId),
  };
}

export function hydrateBuilderStateFromDraft(
  draft: DraftDetail,
  accountCurrency: string,
): BuilderState {
  const p = draft.payload;
  const base = createInitialBuilderState({
    accountId: draft.accountId,
    platform: draft.platform,
    currency: str(p, 'currency', accountCurrency) || accountCurrency,
    kind: draft.kind,
  });

  const daily = str(p, 'dailyBudgetMicros');
  const lifetime = str(p, 'lifetimeBudgetMicros');
  const bidding = asRecord(p['bidding']);
  const biddingStr = str(bidding, 'strategy');

  base.name = str(p, 'name');
  base.objective = str(p, 'objective', base.objective);
  base.parentCampaignId = str(p, 'campaignId');
  base.parentAdGroupId = str(p, 'adGroupId');
  base.endDate = str(p, 'endDate');

  if (lifetime && !daily) {
    base.budgetKind = 'LIFETIME';
    base.budgetAmount = microsToDecimalInput(lifetime);
  } else if (daily) {
    base.budgetKind = 'DAILY';
    base.budgetAmount = microsToDecimalInput(daily);
  }

  if (biddingStr) {
    base.biddingStrategy = biddingStr as BiddingStrategyType;
  }
  const targetCpaMicros = str(bidding, 'targetCpaMicros');
  if (targetCpaMicros) {
    base.targetCpa = microsToDecimalInput(targetCpaMicros);
  }
  if (typeof bidding['targetRoas'] === 'number') {
    base.targetRoas = String(bidding['targetRoas']);
  }

  if (draft.platform === 'GOOGLE') {
    const channelType = str(p, 'channelType', 'SEARCH') as GoogleChannelType;
    base.googleChannelType = channelType;
    base.googleMerchantId = str(p, 'merchantId');
    base.googleSalesCountry = str(p, 'salesCountry', base.googleSalesCountry);
    base.geoTargets = strArr(p, 'geoTargets', base.geoTargets);
    base.languages = strArr(p, 'languages', base.languages);

    if (draft.kind === 'AD') {
      base.googleAdGroups = [
        {
          ...createDefaultGoogleAdGroup(1),
          ads: [hydrateGoogleAd(p, 0, 'https://www.globalbrand.com.bd/')],
        },
      ];
      return base;
    }

    const rawGroups =
      draft.kind === 'AD_GROUP'
        ? [p]
        : channelType === 'PERFORMANCE_MAX' && Array.isArray(p['assetGroups'])
          ? p['assetGroups']
          : Array.isArray(p['adGroups'])
            ? p['adGroups']
            : [];

    const hydratedGroups = rawGroups.map(asRecord).map((ag, idx) => {
      const defGrp = createDefaultGoogleAdGroup(idx + 1);
      const bidRaw = str(ag, 'bidAmountMicros');
      const kws = Array.isArray(ag['keywords']) ? parseKeywords(ag['keywords']) : defGrp.keywords;
      const negs = Array.isArray(ag['negativeKeywords'])
        ? parseKeywords(ag['negativeKeywords'])
        : defGrp.negativeKeywords;

      if (channelType === 'PERFORMANCE_MAX') {
        const longHls = strArr(ag, 'longHeadlines', []);
        const ytUrls = strArr(ag, 'youtubeVideoUrls', []);
        const signal = asRecord(ag['audienceSignal']);
        const defAd = createDefaultGoogleAd(1);
        return {
          ...defGrp,
          name: str(ag, 'name', defGrp.name),
          bidAmount: bidRaw ? microsToDecimalInput(bidRaw) : '',
          keywords: [],
          negativeKeywords: [],
          searchThemes: strArr(signal, 'searchThemes', []),
          ads: [
            {
              ...defAd,
              headlines: strArr(ag, 'headlines', defAd.headlines),
              longHeadline: longHls[0] ?? defAd.longHeadline,
              descriptions: strArr(ag, 'descriptions', defAd.descriptions),
              businessName: str(ag, 'businessName', defAd.businessName),
              finalUrl: str(ag, 'finalUrl', defAd.finalUrl),
              marketingImageAssetIds: strArr(ag, 'marketingImageAssetIds', []),
              squareMarketingImageAssetIds: strArr(ag, 'squareMarketingImageAssetIds', []),
              logoAssetIds: strArr(ag, 'logoAssetIds', []),
              youtubeVideoUrl: ytUrls[0] ?? '',
            },
          ],
        };
      }

      const rawAds = Array.isArray(ag['ads']) ? ag['ads'] : [];
      const hydratedAds =
        rawAds.length > 0
          ? rawAds.map((a, aIdx) => hydrateGoogleAd(asRecord(a), aIdx, 'https://www.globalbrand.com.bd/'))
          : defGrp.ads;

      return {
        ...defGrp,
        name: str(ag, 'name', defGrp.name),
        bidAmount: bidRaw ? microsToDecimalInput(bidRaw) : defGrp.bidAmount,
        keywords: kws,
        negativeKeywords: negs,
        ads: hydratedAds,
      };
    });

    if (hydratedGroups.length > 0) {
      base.googleAdGroups = hydratedGroups;
    }
    return base;
  }

  // META hydration
  base.specialAdCategories = strArr(p, 'specialAdCategories', []);
  base.metaAdvantagePlusShopping = p['advantagePlusShopping'] === true;
  base.metaCatalogId = str(p, 'catalogId');
  base.metaPageId = str(p, 'pageId');

  if (draft.kind === 'AD') {
    base.metaAdSets = [
      {
        ...createDefaultMetaAdSet(1),
        ads: [hydrateMetaAd(p, 0, '')],
      },
    ];
    return base;
  }

  const rawSets =
    draft.kind === 'AD_GROUP'
      ? [p]
      : Array.isArray(p['adSets'])
        ? p['adSets']
        : [];

  if (draft.kind === 'CAMPAIGN' && !daily && !lifetime && rawSets.length > 0) {
    const first = asRecord(rawSets[0]);
    if (first['dailyBudgetMicros'] || first['lifetimeBudgetMicros']) {
      base.metaAdSetBudgetMode = 'ABO';
    }
  }

  const hydratedSets = rawSets.map(asRecord).map((s, idx) => {
    const defSet = createDefaultMetaAdSet(idx + 1);
    const setDaily = str(s, 'dailyBudgetMicros');
    const setLife = str(s, 'lifetimeBudgetMicros');
    const bidRaw = str(s, 'bidAmountMicros');
    const setBidStrat = str(s, 'bidStrategy');
    if (idx === 0 && setBidStrat) {
      base.biddingStrategy = fromMetaBidStrategy(setBidStrat);
    }

    const audience = asRecord(s['audience']);
    const productSetId = str(s, 'productSetId');
    const rawAds = Array.isArray(s['ads']) ? s['ads'] : [];

    // Also inherit top-level campaign pageId if omitted at creative level
    const firstAdCr = rawAds[0] ? asRecord(asRecord(rawAds[0])['creative']) : {};
    if (!base.metaPageId && str(firstAdCr, 'pageId')) {
      base.metaPageId = str(firstAdCr, 'pageId');
    }

    const hydratedAds =
      rawAds.length > 0
        ? rawAds.map((a, aIdx) => hydrateMetaAd(asRecord(a), aIdx, productSetId))
        : defSet.ads;

    const setBudgetKind: 'DAILY' | 'LIFETIME' = setLife && !setDaily ? 'LIFETIME' : 'DAILY';

    return {
      ...defSet,
      name: str(s, 'name', defSet.name),
      budgetKind: setBudgetKind,
      budgetAmount: setLife
        ? microsToDecimalInput(setLife)
        : setDaily
          ? microsToDecimalInput(setDaily)
          : base.budgetAmount,
      optimizationGoal: str(s, 'optimizationGoal', defSet.optimizationGoal),
      billingEvent: str(s, 'billingEvent', defSet.billingEvent),
      pixelId: str(s, 'pixelId'),
      conversionEvent: str(s, 'conversionEvent', defSet.conversionEvent),
      productSetId,
      bidAmount: bidRaw ? microsToDecimalInput(bidRaw) : '',
      ageMin: typeof audience['ageMin'] === 'number' ? audience['ageMin'] : defSet.ageMin,
      ageMax: typeof audience['ageMax'] === 'number' ? audience['ageMax'] : defSet.ageMax,
      genders: strArr(audience, 'genders', defSet.genders),
      geoTargets: strArr(audience, 'geo', defSet.geoTargets),
      interests: parseTargetingEntities(audience['interests']),
      behaviors: parseTargetingEntities(audience['behaviors']),
      customAudienceIds: strArr(audience, 'customAudienceIds', []),
      placements: strArr(s, 'placements', defSet.placements),
      ads: hydratedAds,
    };
  });

  if (hydratedSets.length > 0) {
    base.metaAdSets = hydratedSets;
  }

  return base;
}

function serializeGoogleAdPayload(
  channelType: GoogleChannelType,
  ad: GoogleAdDraft,
): Record<string, unknown> {
  const headlines = ad.headlines.map((h) => h.trim()).filter(Boolean);
  const descriptions = ad.descriptions.map((d) => d.trim()).filter(Boolean);
  const finalUrl = ad.finalUrl.trim();

  if (channelType === 'SHOPPING') {
    return { type: 'SHOPPING_PRODUCT', name: ad.name.trim(), finalUrl };
  }
  if (channelType === 'VIDEO') {
    return {
      type: 'YOUTUBE_VIDEO',
      name: ad.name.trim(),
      youtubeVideoUrl: ad.youtubeVideoUrl.trim(),
      headline: headlines[0] ?? 'Watch Now',
      longHeadline: ad.longHeadline.trim() || headlines[0] || 'Watch Now',
      description: descriptions[0] ?? 'Learn more',
      finalUrl,
    };
  }
  if (channelType === 'DISPLAY') {
    return {
      type: 'RESPONSIVE_DISPLAY',
      name: ad.name.trim(),
      headlines: headlines.slice(0, 5),
      longHeadline: ad.longHeadline.trim() || headlines[0] || 'Shop Now',
      descriptions: descriptions.slice(0, 5),
      businessName: ad.businessName.trim() || 'Global Brand',
      marketingImageAssetIds: ad.marketingImageAssetIds,
      squareMarketingImageAssetIds: ad.squareMarketingImageAssetIds,
      logoAssetIds: ad.logoAssetIds,
      finalUrl,
    };
  }
  return {
    type: 'RSA',
    name: ad.name.trim(),
    headlines,
    descriptions,
    finalUrl,
  };
}

function serializeMetaCreativePayload(state: BuilderState, ad: MetaAdDraft): Record<string, unknown> {
  return {
    type: ad.creativeType,
    primaryText: ad.primaryText.trim(),
    headline: ad.headline.trim(),
    callToAction: ad.callToAction,
    linkUrl: ad.linkUrl.trim(),
    ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
    ...(ad.mediaRef.trim() ? { mediaRef: ad.mediaRef.trim() } : {}),
    ...(ad.creativeType === 'CAROUSEL'
      ? {
          cards: ad.carouselCards.map((c) => ({
            headline: c.headline.trim(),
            description: c.description.trim(),
            linkUrl: c.linkUrl.trim() || ad.linkUrl.trim(),
            callToAction: c.callToAction || ad.callToAction,
            ...(c.mediaRef.trim()
              ? c.mediaRef.trim().startsWith('http')
                ? { picture: c.mediaRef.trim() }
                : { image_hash: c.mediaRef.trim() }
              : {}),
          })),
        }
      : {}),
    ...(ad.creativeType === 'DYNAMIC_CATALOG' && (ad.productSetId.trim() || state.metaAdSets[0]?.productSetId.trim())
      ? { productSetId: ad.productSetId.trim() || state.metaAdSets[0]?.productSetId.trim() }
      : {}),
  };
}

export function serializeBuilderStateToPayload(state: BuilderState): Record<string, unknown> {
  const budgetMicros = tryDecimalToMicrosString(state.budgetAmount) ?? '10000000';
  const budgetField =
    state.budgetKind === 'LIFETIME'
      ? { lifetimeBudgetMicros: budgetMicros }
      : { dailyBudgetMicros: budgetMicros };

  if (state.kind === 'AD') {
    const adName =
      state.platform === 'GOOGLE'
        ? state.googleAdGroups[0]?.ads[0]?.name
        : state.metaAdSets[0]?.ads[0]?.name;
    const creativeId =
      state.platform === 'GOOGLE'
        ? state.googleAdGroups[0]?.ads[0]?.selectedCreativeId
        : state.metaAdSets[0]?.ads[0]?.selectedCreativeId;
    return {
      platform: state.platform,
      adGroupId: state.parentAdGroupId,
      name: (adName ?? '').trim() || state.name.trim(),
      creativeId: creativeId ?? '',
      ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
    };
  }

  if (state.kind === 'AD_GROUP') {
    if (state.platform === 'GOOGLE') {
      const grp = state.googleAdGroups[0] ?? createDefaultGoogleAdGroup(1);
      const bidMicros = tryDecimalToMicrosString(grp.bidAmount);
      return {
        platform: 'GOOGLE',
        campaignId: state.parentCampaignId,
        name: grp.name.trim() || state.name.trim(),
        ...(bidMicros ? { bidAmountMicros: bidMicros } : {}),
        currency: state.currency,
        keywords: grp.keywords.filter((k) => k.text.trim().length > 0),
        negativeKeywords: grp.negativeKeywords.filter((k) => k.text.trim().length > 0),
      };
    }

    const s = state.metaAdSets[0] ?? createDefaultMetaAdSet(1);
    const metaBidMicros = tryDecimalToMicrosString(s.bidAmount);
    return {
      platform: 'META',
      campaignId: state.parentCampaignId,
      name: s.name.trim() || state.name.trim(),
      ...budgetField,
      currency: state.currency,
      optimizationGoal: s.optimizationGoal,
      billingEvent: s.billingEvent,
      bidStrategy: toMetaBidStrategy(state.biddingStrategy, Boolean(metaBidMicros)),
      ...(metaBidMicros ? { bidAmountMicros: metaBidMicros } : {}),
      ...(s.pixelId.trim()
        ? {
            pixelId: s.pixelId.trim(),
            conversionEvent: s.conversionEvent || 'PURCHASE',
          }
        : {}),
      ...(s.productSetId.trim() ? { productSetId: s.productSetId.trim() } : {}),
      audience: {
        ageMin: s.ageMin,
        ageMax: s.ageMax,
        genders: s.genders,
        geo: s.geoTargets,
        interests: s.interests,
        behaviors: s.behaviors,
        ...(s.customAudienceIds.length > 0 ? { customAudienceIds: s.customAudienceIds } : {}),
      },
      placements: s.placements,
    };
  }

  // Full CAMPAIGN tree payload (docs/API.md §3.2)
  if (state.platform === 'GOOGLE') {
    const targetCpaMicros = tryDecimalToMicrosString(state.targetCpa);
    const targetRoas = parsePositiveDecimalRatio(state.targetRoas);
    const channelType = state.googleChannelType;

    const biddingObj: Record<string, unknown> = { strategy: state.biddingStrategy };
    if (
      (state.biddingStrategy === 'MAXIMIZE_CONVERSIONS' || state.biddingStrategy === 'TARGET_CPA') &&
      targetCpaMicros
    ) {
      biddingObj['targetCpaMicros'] = targetCpaMicros;
    }
    if (
      (state.biddingStrategy === 'MAXIMIZE_CONVERSION_VALUE' ||
        state.biddingStrategy === 'TARGET_ROAS') &&
      targetRoas !== undefined
    ) {
      biddingObj['targetRoas'] = targetRoas;
    }

    if (channelType === 'PERFORMANCE_MAX') {
      return {
        platform: 'GOOGLE',
        channelType: 'PERFORMANCE_MAX',
        name: state.name.trim(),
        ...budgetField,
        currency: state.currency,
        ...(state.endDate ? { endDate: state.endDate } : {}),
        ...(state.adSchedule.length > 0 ? { adSchedule: state.adSchedule } : {}),
        bidding: biddingObj,
        geoTargets: state.geoTargets,
        languages: state.languages,
        assetGroups: state.googleAdGroups.map((ag, idx) => {
          const primaryAd = ag.ads[0] ?? createDefaultGoogleAd(1);
          return {
            name: ag.name.trim() || `PMax Asset Group ${idx + 1}`,
            finalUrl: primaryAd.finalUrl.trim(),
            headlines: primaryAd.headlines.map((h) => h.trim()).filter(Boolean),
            longHeadlines: primaryAd.longHeadline.trim() ? [primaryAd.longHeadline.trim()] : [],
            descriptions: primaryAd.descriptions.map((d) => d.trim()).filter(Boolean),
            businessName: primaryAd.businessName.trim(),
            marketingImageAssetIds: primaryAd.marketingImageAssetIds,
            squareMarketingImageAssetIds: primaryAd.squareMarketingImageAssetIds,
            logoAssetIds: primaryAd.logoAssetIds,
            ...(primaryAd.youtubeVideoUrl.trim()
              ? { youtubeVideoUrls: [primaryAd.youtubeVideoUrl.trim()] }
              : {}),
            ...(ag.searchThemes.length > 0
              ? { audienceSignal: { searchThemes: ag.searchThemes } }
              : {}),
          };
        }),
      };
    }

    return {
      platform: 'GOOGLE',
      channelType,
      name: state.name.trim(),
      ...budgetField,
      currency: state.currency,
      ...(channelType === 'SHOPPING' && state.googleMerchantId.trim()
        ? {
            merchantId: state.googleMerchantId.trim(),
            salesCountry: state.googleSalesCountry.trim().toUpperCase() || 'BD',
          }
        : {}),
      ...(state.endDate ? { endDate: state.endDate } : {}),
      ...(state.adSchedule.length > 0 ? { adSchedule: state.adSchedule } : {}),
      bidding: biddingObj,
      geoTargets: state.geoTargets,
      languages: state.languages,
      adGroups: state.googleAdGroups.map((ag, idx) => {
        const bidMicros = tryDecimalToMicrosString(ag.bidAmount);
        return {
          name: ag.name.trim() || `Ad Group ${idx + 1}`,
          ...(bidMicros ? { bidAmountMicros: bidMicros } : {}),
          ...(channelType === 'SEARCH'
            ? {
                keywords: ag.keywords.filter((k) => k.text.trim().length > 0),
                negativeKeywords: ag.negativeKeywords.filter((k) => k.text.trim().length > 0),
              }
            : {}),
          ads: ag.ads.map((ad) => serializeGoogleAdPayload(channelType, ad)),
        };
      }),
    };
  }

  // META CAMPAIGN tree
  const isCbo = state.metaAdSetBudgetMode === 'CBO' || state.metaAdvantagePlusShopping;

  return {
    platform: 'META',
    name: state.name.trim(),
    objective: state.metaAdvantagePlusShopping
      ? 'OUTCOME_SALES'
      : state.objective || 'OUTCOME_SALES',
    ...(isCbo ? budgetField : {}),
    currency: state.currency,
    ...(state.endDate ? { endDate: state.endDate } : {}),
    ...(state.adSchedule.length > 0 ? { adSchedule: state.adSchedule } : {}),
    specialAdCategories: state.specialAdCategories,
    ...(state.metaAdvantagePlusShopping ? { advantagePlusShopping: true } : {}),
    ...(state.metaCatalogId.trim() ? { catalogId: state.metaCatalogId.trim() } : {}),
    ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
    adSets: state.metaAdSets.map((s, idx) => {
      const metaBidMicros = tryDecimalToMicrosString(s.bidAmount);
      const metaBidStrategy = toMetaBidStrategy(state.biddingStrategy, Boolean(metaBidMicros));
      const setBudgetMicros = tryDecimalToMicrosString(s.budgetAmount) ?? '10000000';
      const setBudgetField = isCbo
        ? { dailyBudgetMicros: null }
        : s.budgetKind === 'LIFETIME'
          ? { lifetimeBudgetMicros: setBudgetMicros }
          : { dailyBudgetMicros: setBudgetMicros };

      return {
        name: s.name.trim() || `Ad Set ${idx + 1}`,
        ...setBudgetField,
        optimizationGoal: s.optimizationGoal,
        billingEvent: s.billingEvent,
        bidStrategy: metaBidStrategy,
        ...(metaBidMicros ? { bidAmountMicros: metaBidMicros } : {}),
        ...(s.pixelId.trim()
          ? {
              pixelId: s.pixelId.trim(),
              conversionEvent: s.conversionEvent || 'PURCHASE',
            }
          : {}),
        ...(s.productSetId.trim() ? { productSetId: s.productSetId.trim() } : {}),
        audience: {
          ageMin: s.ageMin,
          ageMax: s.ageMax,
          genders: s.genders,
          geo: s.geoTargets,
          interests: s.interests,
          behaviors: s.behaviors,
          ...(s.customAudienceIds.length > 0 ? { customAudienceIds: s.customAudienceIds } : {}),
        },
        placements: s.placements,
        ads: s.ads.map((ad, aIdx) =>
          ad.selectedCreativeId
            ? {
                name: ad.name.trim() || `Ad ${aIdx + 1}`,
                creativeId: ad.selectedCreativeId,
                ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
              }
            : {
                name: ad.name.trim() || `Ad ${aIdx + 1}`,
                creative: serializeMetaCreativePayload(state, ad),
              },
        ),
      };
    }),
  };
}
