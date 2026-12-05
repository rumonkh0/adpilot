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
  // Meta campaign-level native options
  metaAdvantagePlusShopping: boolean;
  metaCatalogId: string;
  metaAdSetBudgetMode: 'CBO' | 'ABO';
  metaPageId: string;
  // Google campaign-level native options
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
  // Group / Ad Set settings
  adGroupName: string;
  adGroupBidAmount: string;
  geoTargets: string[];
  languages: string[];
  keywords: KeywordInputRow[];
  negativeKeywords: KeywordInputRow[];
  metaOptimizationGoal: string;
  metaBillingEvent: string;
  metaPixelId: string;
  metaConversionEvent: string;
  metaProductSetId: string;
  metaBidAmount: string;
  metaAgeMin: number;
  metaAgeMax: number;
  metaGenders: string[];
  metaInterests: MetaTargetingEntity[];
  metaBehaviors: MetaTargetingEntity[];
  metaCustomAudienceIds: string[];
  metaPlacements: string[];
  // Ad & Creative settings
  adName: string;
  selectedCreativeId: string;
  googleHeadlines: string[];
  googleLongHeadline: string;
  googleDescriptions: string[];
  googleBusinessName: string;
  googleFinalUrl: string;
  googleMarketingImageAssetIds: string[];
  googleSquareMarketingImageAssetIds: string[];
  googleLogoAssetIds: string[];
  googleYoutubeVideoUrl: string;
  googleSearchThemes: string[];
  metaCreativeType: MetaCreativeFormat;
  metaPrimaryText: string;
  metaHeadline: string;
  metaCta: string;
  metaLinkUrl: string;
  metaMediaRef: string;
  metaCarouselCards: MetaCarouselCard[];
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
    adGroupName: isGoogle ? 'Core Search Ad Group' : 'Prospecting Ad Set',
    adGroupBidAmount: isGoogle ? '0.50' : '',
    geoTargets: ['BD'],
    languages: ['en'],
    keywords: isGoogle ? [{ text: 'global brand electronics', matchType: 'PHRASE' }] : [],
    negativeKeywords: isGoogle ? [{ text: 'free', matchType: 'PHRASE' }] : [],
    metaOptimizationGoal: 'OFFSITE_CONVERSIONS',
    metaBillingEvent: 'IMPRESSIONS',
    metaPixelId: '',
    metaConversionEvent: 'PURCHASE',
    metaProductSetId: '',
    metaBidAmount: '',
    metaAgeMin: 20,
    metaAgeMax: 45,
    metaGenders: ['ALL'],
    metaInterests: [],
    metaBehaviors: [],
    metaCustomAudienceIds: [],
    metaPlacements: ['facebook_feed', 'instagram_reels'],
    adName: 'Primary Ad v1',
    selectedCreativeId: '',
    googleHeadlines: [
      'Official Global Brand Store',
      'Shop Genuine Electronics',
      'Fast Nationwide Delivery',
    ],
    googleLongHeadline: 'Official Global Brand Electronics With Warranty',
    googleDescriptions: [
      'Explore official electronics, laptops, and accessories with full warranty.',
      'Order online today from Global Brand with reliable customer support.',
    ],
    googleBusinessName: 'Global Brand',
    googleFinalUrl: 'https://www.globalbrand.com.bd/',
    googleMarketingImageAssetIds: [],
    googleSquareMarketingImageAssetIds: [],
    googleLogoAssetIds: [],
    googleYoutubeVideoUrl: '',
    googleSearchThemes: [],
    metaCreativeType: 'IMAGE',
    metaPrimaryText: 'Discover official electronics and seasonal offers from Global Brand.',
    metaHeadline: 'Shop Official Tech Deals',
    metaCta: 'SHOP_NOW',
    metaLinkUrl: 'https://www.globalbrand.com.bd/',
    metaMediaRef: '',
    metaCarouselCards: [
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

function parsePositiveDecimalRatio(input: string): number | undefined {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,4})?$/.test(trimmed)) return undefined;
  const val = Number(trimmed);
  return val > 0 ? val : undefined;
}

function toMetaBidStrategy(strategy: BiddingStrategyType, hasBidCap: boolean): string {
  if (strategy === 'COST_CAP') return 'COST_CAP';
  if (strategy === 'LOWEST_COST_WITH_BID_CAP' || (hasBidCap && strategy === 'LOWEST_COST_WITHOUT_CAP')) {
    return 'LOWEST_COST_WITH_BID_CAP';
  }
  return 'LOWEST_COST_WITHOUT_CAP';
}

function fromMetaBidStrategy(raw: string): BiddingStrategyType {
  if (raw === 'COST_CAP') return 'COST_CAP';
  if (raw === 'LOWEST_COST_WITH_BID_CAP') return 'LOWEST_COST_WITH_BID_CAP';
  return 'LOWEST_COST_WITHOUT_CAP';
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
  base.selectedCreativeId = str(p, 'creativeId');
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
    base.googleBusinessName = str(p, 'businessName', base.googleBusinessName);
    base.geoTargets = strArr(p, 'geoTargets', base.geoTargets);
    base.languages = strArr(p, 'languages', base.languages);

    const agList =
      channelType === 'PERFORMANCE_MAX' && Array.isArray(p['assetGroups'])
        ? p['assetGroups']
        : Array.isArray(p['adGroups'])
          ? p['adGroups']
          : [];
    const firstAg = draft.kind === 'AD_GROUP' ? p : asRecord(agList[0]);
    if (Object.keys(firstAg).length > 0) {
      base.adGroupName = str(firstAg, 'name', base.adGroupName);
      const bidRaw = str(firstAg, 'bidAmountMicros');
      if (bidRaw) base.adGroupBidAmount = microsToDecimalInput(bidRaw);

      if (channelType === 'PERFORMANCE_MAX') {
        base.googleHeadlines = strArr(firstAg, 'headlines', base.googleHeadlines);
        const longHl = strArr(firstAg, 'longHeadlines', []);
        if (longHl[0]) base.googleLongHeadline = longHl[0];
        base.googleDescriptions = strArr(firstAg, 'descriptions', base.googleDescriptions);
        base.googleBusinessName = str(firstAg, 'businessName', base.googleBusinessName);
        base.googleFinalUrl = str(firstAg, 'finalUrl', base.googleFinalUrl);
        base.googleMarketingImageAssetIds = strArr(firstAg, 'marketingImageAssetIds', []);
        base.googleSquareMarketingImageAssetIds = strArr(firstAg, 'squareMarketingImageAssetIds', []);
        base.googleLogoAssetIds = strArr(firstAg, 'logoAssetIds', []);
        const ytUrls = strArr(firstAg, 'youtubeVideoUrls', []);
        if (ytUrls[0]) base.googleYoutubeVideoUrl = ytUrls[0];
        const signal = asRecord(firstAg['audienceSignal']);
        base.googleSearchThemes = strArr(signal, 'searchThemes', []);
      }

      if (Array.isArray(firstAg['keywords'])) {
        base.keywords = firstAg['keywords']
          .map(asRecord)
          .filter((k) => str(k, 'text'))
          .map((k) => ({
            text: str(k, 'text'),
            matchType: str(k, 'matchType', 'PHRASE') as KeywordInputRow['matchType'],
          }));
      }
      if (Array.isArray(firstAg['negativeKeywords'])) {
        base.negativeKeywords = firstAg['negativeKeywords']
          .map(asRecord)
          .filter((k) => str(k, 'text'))
          .map((k) => ({
            text: str(k, 'text'),
            matchType: str(k, 'matchType', 'PHRASE') as KeywordInputRow['matchType'],
          }));
      }
      const ads = Array.isArray(firstAg['ads']) ? firstAg['ads'] : [];
      const firstAd = asRecord(ads[0]);
      if (Object.keys(firstAd).length > 0) {
        base.googleHeadlines = strArr(firstAd, 'headlines', base.googleHeadlines);
        base.googleDescriptions = strArr(firstAd, 'descriptions', base.googleDescriptions);
        base.googleFinalUrl = str(firstAd, 'finalUrl', base.googleFinalUrl);
        base.googleLongHeadline = str(firstAd, 'longHeadline', base.googleLongHeadline);
        base.googleBusinessName = str(firstAd, 'businessName', base.googleBusinessName);
        base.googleMarketingImageAssetIds = strArr(firstAd, 'marketingImageAssetIds', []);
        base.googleSquareMarketingImageAssetIds = strArr(firstAd, 'squareMarketingImageAssetIds', []);
        base.googleLogoAssetIds = strArr(firstAd, 'logoAssetIds', []);
        base.googleYoutubeVideoUrl = str(firstAd, 'youtubeVideoUrl', base.googleYoutubeVideoUrl);
      }
    }
  } else {
    base.specialAdCategories = strArr(p, 'specialAdCategories', []);
    base.metaAdvantagePlusShopping = p['advantagePlusShopping'] === true;
    base.metaCatalogId = str(p, 'catalogId');
    base.metaPageId = str(p, 'pageId');
    const adSets = Array.isArray(p['adSets']) ? p['adSets'] : [];
    const firstSet = draft.kind === 'AD_GROUP' ? p : asRecord(adSets[0]);
    if (draft.kind === 'CAMPAIGN' && !daily && !lifetime && (firstSet['dailyBudgetMicros'] || firstSet['lifetimeBudgetMicros'])) {
      base.metaAdSetBudgetMode = 'ABO';
      const setDaily = str(firstSet, 'dailyBudgetMicros');
      const setLife = str(firstSet, 'lifetimeBudgetMicros');
      if (setLife) {
        base.budgetKind = 'LIFETIME';
        base.budgetAmount = microsToDecimalInput(setLife);
      } else if (setDaily) {
        base.budgetKind = 'DAILY';
        base.budgetAmount = microsToDecimalInput(setDaily);
      }
    }
    if (Object.keys(firstSet).length > 0) {
      base.adGroupName = str(firstSet, 'name', base.adGroupName);
      base.metaOptimizationGoal = str(firstSet, 'optimizationGoal', base.metaOptimizationGoal);
      base.metaBillingEvent = str(firstSet, 'billingEvent', base.metaBillingEvent);
      base.metaPixelId = str(firstSet, 'pixelId');
      base.metaConversionEvent = str(firstSet, 'conversionEvent', base.metaConversionEvent);
      base.metaProductSetId = str(firstSet, 'productSetId');
      const bidRaw = str(firstSet, 'bidAmountMicros');
      if (bidRaw) base.metaBidAmount = microsToDecimalInput(bidRaw);
      const setBidStrat = str(firstSet, 'bidStrategy');
      if (setBidStrat) base.biddingStrategy = fromMetaBidStrategy(setBidStrat);

      const audience = asRecord(firstSet['audience']);
      if (typeof audience['ageMin'] === 'number') base.metaAgeMin = audience['ageMin'];
      if (typeof audience['ageMax'] === 'number') base.metaAgeMax = audience['ageMax'];
      base.metaGenders = strArr(audience, 'genders', base.metaGenders);
      base.geoTargets = strArr(audience, 'geo', base.geoTargets);
      base.metaInterests = parseTargetingEntities(audience['interests']);
      base.metaBehaviors = parseTargetingEntities(audience['behaviors']);
      base.metaCustomAudienceIds = strArr(audience, 'customAudienceIds', []);
      base.metaPlacements = strArr(firstSet, 'placements', base.metaPlacements);

      const ads = Array.isArray(firstSet['ads']) ? firstSet['ads'] : [];
      const firstAd = asRecord(ads[0]);
      if (Object.keys(firstAd).length > 0) {
        base.adName = str(firstAd, 'name', base.adName);
        base.selectedCreativeId = str(firstAd, 'creativeId');
        const cr = asRecord(firstAd['creative']);
        if (Object.keys(cr).length > 0) {
          const crType = str(cr, 'type', 'IMAGE') as MetaCreativeFormat;
          base.metaCreativeType = crType;
          base.metaPageId = str(cr, 'pageId', base.metaPageId);
          base.metaPrimaryText = str(cr, 'primaryText', base.metaPrimaryText);
          base.metaHeadline = str(cr, 'headline', base.metaHeadline);
          base.metaCta = str(cr, 'callToAction', base.metaCta);
          base.metaLinkUrl = str(cr, 'linkUrl', base.metaLinkUrl);
          base.metaMediaRef = str(cr, 'mediaRef', base.metaMediaRef);
          if (Array.isArray(cr['cards'])) {
            base.metaCarouselCards = cr['cards'].map(asRecord).map((card) => ({
              headline: str(card, 'headline', str(card, 'name')),
              description: str(card, 'description'),
              linkUrl: str(card, 'linkUrl', str(card, 'link', base.metaLinkUrl)),
              mediaRef: str(card, 'mediaRef', str(card, 'image_hash', str(card, 'picture'))),
              callToAction: str(card, 'callToAction', base.metaCta),
            }));
          }
        }
      }
    }
  }

  return base;
}

export function serializeBuilderStateToPayload(state: BuilderState): Record<string, unknown> {
  const budgetMicros = tryDecimalToMicrosString(state.budgetAmount) ?? '10000000';
  const budgetField =
    state.budgetKind === 'LIFETIME'
      ? { lifetimeBudgetMicros: budgetMicros }
      : { dailyBudgetMicros: budgetMicros };

  if (state.kind === 'AD') {
    return {
      platform: state.platform,
      adGroupId: state.parentAdGroupId,
      name: state.adName.trim() || state.name.trim(),
      creativeId: state.selectedCreativeId,
      ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
    };
  }

  if (state.kind === 'AD_GROUP') {
    if (state.platform === 'GOOGLE') {
      const bidMicros = tryDecimalToMicrosString(state.adGroupBidAmount);
      return {
        platform: 'GOOGLE',
        campaignId: state.parentCampaignId,
        name: state.adGroupName.trim() || state.name.trim(),
        ...(bidMicros ? { bidAmountMicros: bidMicros } : {}),
        currency: state.currency,
        keywords: state.keywords.filter((k) => k.text.trim().length > 0),
        negativeKeywords: state.negativeKeywords.filter((k) => k.text.trim().length > 0),
      };
    }

    const metaBidMicros = tryDecimalToMicrosString(state.metaBidAmount);
    return {
      platform: 'META',
      campaignId: state.parentCampaignId,
      name: state.adGroupName.trim() || state.name.trim(),
      ...budgetField,
      currency: state.currency,
      optimizationGoal: state.metaOptimizationGoal,
      billingEvent: state.metaBillingEvent,
      bidStrategy: toMetaBidStrategy(state.biddingStrategy, Boolean(metaBidMicros)),
      ...(metaBidMicros ? { bidAmountMicros: metaBidMicros } : {}),
      ...(state.metaPixelId.trim()
        ? {
            pixelId: state.metaPixelId.trim(),
            conversionEvent: state.metaConversionEvent || 'PURCHASE',
          }
        : {}),
      ...(state.metaProductSetId.trim() ? { productSetId: state.metaProductSetId.trim() } : {}),
      audience: {
        ageMin: state.metaAgeMin,
        ageMax: state.metaAgeMax,
        genders: state.metaGenders,
        geo: state.geoTargets,
        interests: state.metaInterests,
        behaviors: state.metaBehaviors,
        ...(state.metaCustomAudienceIds.length > 0
          ? { customAudienceIds: state.metaCustomAudienceIds }
          : {}),
      },
      placements: state.metaPlacements,
    };
  }

  // Full CAMPAIGN tree payload (docs/API.md §3.2)
  if (state.platform === 'GOOGLE') {
    const bidMicros = tryDecimalToMicrosString(state.adGroupBidAmount);
    const targetCpaMicros = tryDecimalToMicrosString(state.targetCpa);
    const targetRoas = parsePositiveDecimalRatio(state.targetRoas);
    const headlines = state.googleHeadlines.map((h) => h.trim()).filter(Boolean);
    const descriptions = state.googleDescriptions.map((d) => d.trim()).filter(Boolean);
    const finalUrl = state.googleFinalUrl.trim();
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
        assetGroups: [
          {
            name: state.adGroupName.trim() || 'PMax Asset Group',
            finalUrl,
            headlines,
            longHeadlines: state.googleLongHeadline.trim()
              ? [state.googleLongHeadline.trim()]
              : [],
            descriptions,
            businessName: state.googleBusinessName.trim(),
            marketingImageAssetIds: state.googleMarketingImageAssetIds,
            squareMarketingImageAssetIds: state.googleSquareMarketingImageAssetIds,
            logoAssetIds: state.googleLogoAssetIds,
            ...(state.googleYoutubeVideoUrl.trim()
              ? { youtubeVideoUrls: [state.googleYoutubeVideoUrl.trim()] }
              : {}),
            ...(state.googleSearchThemes.length > 0
              ? { audienceSignal: { searchThemes: state.googleSearchThemes } }
              : {}),
          },
        ],
      };
    }

    const adPayload: Record<string, unknown> =
      channelType === 'SHOPPING'
        ? { type: 'SHOPPING_PRODUCT', finalUrl }
        : channelType === 'VIDEO'
          ? {
              type: 'YOUTUBE_VIDEO',
              youtubeVideoUrl: state.googleYoutubeVideoUrl.trim(),
              headline: headlines[0] ?? 'Watch Now',
              longHeadline: state.googleLongHeadline.trim() || headlines[0] || 'Watch Now',
              description: descriptions[0] ?? 'Learn more',
              finalUrl,
            }
          : channelType === 'DISPLAY'
            ? {
                type: 'RESPONSIVE_DISPLAY',
                headlines: headlines.slice(0, 5),
                longHeadline: state.googleLongHeadline.trim() || headlines[0] || 'Shop Now',
                descriptions: descriptions.slice(0, 5),
                businessName: state.googleBusinessName.trim() || 'Global Brand',
                marketingImageAssetIds: state.googleMarketingImageAssetIds,
                squareMarketingImageAssetIds: state.googleSquareMarketingImageAssetIds,
                logoAssetIds: state.googleLogoAssetIds,
                finalUrl,
              }
            : {
                type: 'RSA',
                headlines,
                descriptions,
                finalUrl,
              };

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
      adGroups: [
        {
          name: state.adGroupName.trim() || 'Ad Group 1',
          ...(bidMicros ? { bidAmountMicros: bidMicros } : {}),
          ...(channelType === 'SEARCH'
            ? {
                keywords: state.keywords.filter((k) => k.text.trim().length > 0),
                negativeKeywords: state.negativeKeywords.filter((k) => k.text.trim().length > 0),
              }
            : {}),
          ads: [adPayload],
        },
      ],
    };
  }

  // META CAMPAIGN tree
  const isCbo = state.metaAdSetBudgetMode === 'CBO' || state.metaAdvantagePlusShopping;
  const metaBidMicros = tryDecimalToMicrosString(state.metaBidAmount);
  const metaBidStrategy = toMetaBidStrategy(state.biddingStrategy, Boolean(metaBidMicros));

  const creativePayload: Record<string, unknown> = {
    type: state.metaCreativeType,
    primaryText: state.metaPrimaryText.trim(),
    headline: state.metaHeadline.trim(),
    callToAction: state.metaCta,
    linkUrl: state.metaLinkUrl.trim(),
    ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
    ...(state.metaMediaRef.trim() ? { mediaRef: state.metaMediaRef.trim() } : {}),
    ...(state.metaCreativeType === 'CAROUSEL'
      ? {
          cards: state.metaCarouselCards.map((c) => ({
            headline: c.headline.trim(),
            description: c.description.trim(),
            linkUrl: c.linkUrl.trim() || state.metaLinkUrl.trim(),
            callToAction: c.callToAction || state.metaCta,
            ...(c.mediaRef.trim()
              ? c.mediaRef.trim().startsWith('http')
                ? { picture: c.mediaRef.trim() }
                : { image_hash: c.mediaRef.trim() }
              : {}),
          })),
        }
      : {}),
    ...(state.metaCreativeType === 'DYNAMIC_CATALOG' && state.metaProductSetId.trim()
      ? { productSetId: state.metaProductSetId.trim() }
      : {}),
  };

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
    adSets: [
      {
        name: state.adGroupName.trim() || 'Ad Set 1',
        ...(isCbo ? { dailyBudgetMicros: null } : budgetField),
        optimizationGoal: state.metaOptimizationGoal,
        billingEvent: state.metaBillingEvent,
        bidStrategy: metaBidStrategy,
        ...(metaBidMicros ? { bidAmountMicros: metaBidMicros } : {}),
        ...(state.metaPixelId.trim()
          ? {
              pixelId: state.metaPixelId.trim(),
              conversionEvent: state.metaConversionEvent || 'PURCHASE',
            }
          : {}),
        ...(state.metaProductSetId.trim() ? { productSetId: state.metaProductSetId.trim() } : {}),
        audience: {
          ageMin: state.metaAgeMin,
          ageMax: state.metaAgeMax,
          genders: state.metaGenders,
          geo: state.geoTargets,
          interests: state.metaInterests,
          behaviors: state.metaBehaviors,
          ...(state.metaCustomAudienceIds.length > 0
            ? { customAudienceIds: state.metaCustomAudienceIds }
            : {}),
        },
        placements: state.metaPlacements,
        ads: [
          state.selectedCreativeId
            ? {
                name: state.adName.trim() || 'Ad 1',
                creativeId: state.selectedCreativeId,
                ...(state.metaPageId.trim() ? { pageId: state.metaPageId.trim() } : {}),
              }
            : {
                name: state.adName.trim() || 'Ad 1',
                creative: creativePayload,
              },
        ],
      },
    ],
  };
}
