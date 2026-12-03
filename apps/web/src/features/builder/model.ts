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
  budgetKind: 'DAILY' | 'LIFETIME';
  budgetAmount: string;
  endDate: string;
  biddingStrategy: BiddingStrategyType;
  adSchedule: AdScheduleWindow[];
  // Group / Set settings
  adGroupName: string;
  adGroupBidAmount: string;
  geoTargets: string[];
  languages: string[];
  keywords: KeywordInputRow[];
  negativeKeywords: KeywordInputRow[];
  metaAgeMin: number;
  metaAgeMax: number;
  metaGenders: string[];
  metaInterests: string[];
  metaPlacements: string[];
  // Ad & Creative settings
  adName: string;
  selectedCreativeId: string;
  googleHeadlines: string[];
  googleDescriptions: string[];
  googleFinalUrl: string;
  metaCreativeType: 'IMAGE' | 'VIDEO' | 'CAROUSEL';
  metaPrimaryText: string;
  metaHeadline: string;
  metaCta: string;
  metaLinkUrl: string;
  metaMediaRef: string;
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
    budgetKind: 'DAILY',
    budgetAmount: '25.00',
    endDate: '',
    biddingStrategy: isGoogle ? 'MAXIMIZE_CONVERSIONS' : 'LOWEST_COST_WITHOUT_CAP',
    adSchedule: [],
    adGroupName: isGoogle ? 'Core Search Ad Group' : 'Prospecting Ad Set',
    adGroupBidAmount: isGoogle ? '0.50' : '',
    geoTargets: ['BD'],
    languages: ['en'],
    keywords: isGoogle ? [{ text: 'global brand electronics', matchType: 'PHRASE' }] : [],
    negativeKeywords: isGoogle ? [{ text: 'free', matchType: 'PHRASE' }] : [],
    metaAgeMin: 20,
    metaAgeMax: 45,
    metaGenders: ['ALL'],
    metaInterests: ['Online shopping'],
    metaPlacements: ['facebook_feed', 'instagram_reels'],
    adName: 'Primary Ad v1',
    selectedCreativeId: '',
    googleHeadlines: [
      'Official Global Brand Store',
      'Shop Genuine Electronics',
      'Fast Nationwide Delivery',
    ],
    googleDescriptions: [
      'Explore official electronics, laptops, and accessories with full warranty.',
      'Order online today from Global Brand with reliable customer support.',
    ],
    googleFinalUrl: 'https://www.globalbrand.com.bd/',
    metaCreativeType: 'IMAGE',
    metaPrimaryText: 'Discover official electronics and seasonal offers from Global Brand.',
    metaHeadline: 'Shop Official Tech Deals',
    metaCta: 'SHOP_NOW',
    metaLinkUrl: 'https://www.globalbrand.com.bd/',
    metaMediaRef: 'demo_asset_hero',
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

  if (draft.platform === 'GOOGLE') {
    base.geoTargets = strArr(p, 'geoTargets', base.geoTargets);
    base.languages = strArr(p, 'languages', base.languages);
    const agList = Array.isArray(p['adGroups']) ? p['adGroups'] : [];
    const firstAg = draft.kind === 'AD_GROUP' ? p : asRecord(agList[0]);
    if (Object.keys(firstAg).length > 0) {
      base.adGroupName = str(firstAg, 'name', base.adGroupName);
      const bidRaw = str(firstAg, 'bidAmountMicros');
      if (bidRaw) base.adGroupBidAmount = microsToDecimalInput(bidRaw);

      if (Array.isArray(firstAg['keywords'])) {
        base.keywords = firstAg['keywords']
          .map(asRecord)
          .filter((k) => str(k, 'text'))
          .map((k) => ({
            text: str(k, 'text'),
            matchType: (str(k, 'matchType', 'PHRASE') as KeywordInputRow['matchType']),
          }));
      }
      if (Array.isArray(firstAg['negativeKeywords'])) {
        base.negativeKeywords = firstAg['negativeKeywords']
          .map(asRecord)
          .filter((k) => str(k, 'text'))
          .map((k) => ({
            text: str(k, 'text'),
            matchType: (str(k, 'matchType', 'PHRASE') as KeywordInputRow['matchType']),
          }));
      }
      const ads = Array.isArray(firstAg['ads']) ? firstAg['ads'] : [];
      const firstAd = asRecord(ads[0]);
      if (Object.keys(firstAd).length > 0) {
        base.googleHeadlines = strArr(firstAd, 'headlines', base.googleHeadlines);
        base.googleDescriptions = strArr(firstAd, 'descriptions', base.googleDescriptions);
        base.googleFinalUrl = str(firstAd, 'finalUrl', base.googleFinalUrl);
      }
    }
  } else {
    base.specialAdCategories = strArr(p, 'specialAdCategories', []);
    const adSets = Array.isArray(p['adSets']) ? p['adSets'] : [];
    const firstSet = draft.kind === 'AD_GROUP' ? p : asRecord(adSets[0]);
    if (Object.keys(firstSet).length > 0) {
      base.adGroupName = str(firstSet, 'name', base.adGroupName);
      const audience = asRecord(firstSet['audience']);
      if (typeof audience['ageMin'] === 'number') base.metaAgeMin = audience['ageMin'];
      if (typeof audience['ageMax'] === 'number') base.metaAgeMax = audience['ageMax'];
      base.metaGenders = strArr(audience, 'genders', base.metaGenders);
      base.geoTargets = strArr(audience, 'geo', base.geoTargets);
      base.metaInterests = strArr(audience, 'interests', base.metaInterests);
      base.metaPlacements = strArr(firstSet, 'placements', base.metaPlacements);

      const ads = Array.isArray(firstSet['ads']) ? firstSet['ads'] : [];
      const firstAd = asRecord(ads[0]);
      if (Object.keys(firstAd).length > 0) {
        base.adName = str(firstAd, 'name', base.adName);
        base.selectedCreativeId = str(firstAd, 'creativeId');
        const cr = asRecord(firstAd['creative']);
        if (Object.keys(cr).length > 0) {
          base.metaPrimaryText = str(cr, 'primaryText', base.metaPrimaryText);
          base.metaHeadline = str(cr, 'headline', base.metaHeadline);
          base.metaCta = str(cr, 'callToAction', base.metaCta);
          base.metaLinkUrl = str(cr, 'linkUrl', base.metaLinkUrl);
          base.metaMediaRef = str(cr, 'mediaRef', base.metaMediaRef);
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

    return {
      platform: 'META',
      campaignId: state.parentCampaignId,
      name: state.adGroupName.trim() || state.name.trim(),
      ...budgetField,
      currency: state.currency,
      audience: {
        ageMin: state.metaAgeMin,
        ageMax: state.metaAgeMax,
        genders: state.metaGenders,
        geo: state.geoTargets,
        interests: state.metaInterests,
      },
      placements: state.metaPlacements,
    };
  }

  // Full CAMPAIGN tree payload (docs/API.md §3.2)
  if (state.platform === 'GOOGLE') {
    const bidMicros = tryDecimalToMicrosString(state.adGroupBidAmount);
    return {
      platform: 'GOOGLE',
      channelType: 'SEARCH',
      name: state.name.trim(),
      ...budgetField,
      currency: state.currency,
      ...(state.endDate ? { endDate: state.endDate } : {}),
      ...(state.adSchedule.length > 0 ? { adSchedule: state.adSchedule } : {}),
      bidding: { strategy: state.biddingStrategy },
      geoTargets: state.geoTargets,
      languages: state.languages,
      adGroups: [
        {
          name: state.adGroupName.trim() || 'Ad Group 1',
          ...(bidMicros ? { bidAmountMicros: bidMicros } : {}),
          keywords: state.keywords.filter((k) => k.text.trim().length > 0),
          negativeKeywords: state.negativeKeywords.filter((k) => k.text.trim().length > 0),
          ads: [
            {
              type: 'RSA',
              headlines: state.googleHeadlines.map((h) => h.trim()).filter(Boolean),
              descriptions: state.googleDescriptions.map((d) => d.trim()).filter(Boolean),
              finalUrl: state.googleFinalUrl.trim(),
            },
          ],
        },
      ],
    };
  }

  return {
    platform: 'META',
    name: state.name.trim(),
    objective: state.objective || 'OUTCOME_SALES',
    ...budgetField,
    currency: state.currency,
    ...(state.endDate ? { endDate: state.endDate } : {}),
    ...(state.adSchedule.length > 0 ? { adSchedule: state.adSchedule } : {}),
    specialAdCategories: state.specialAdCategories,
    adSets: [
      {
        name: state.adGroupName.trim() || 'Ad Set 1',
        dailyBudgetMicros: null,
        audience: {
          ageMin: state.metaAgeMin,
          ageMax: state.metaAgeMax,
          genders: state.metaGenders,
          geo: state.geoTargets,
          interests: state.metaInterests,
        },
        placements: state.metaPlacements,
        ads: [
          state.selectedCreativeId
            ? {
                name: state.adName.trim() || 'Ad 1',
                creativeId: state.selectedCreativeId,
              }
            : {
                name: state.adName.trim() || 'Ad 1',
                creative: {
                  type: state.metaCreativeType,
                  primaryText: state.metaPrimaryText.trim(),
                  headline: state.metaHeadline.trim(),
                  callToAction: state.metaCta,
                  linkUrl: state.metaLinkUrl.trim(),
                  mediaRef: state.metaMediaRef.trim() || 'demo_asset_hero',
                },
              },
        ],
      },
    ],
  };
}
