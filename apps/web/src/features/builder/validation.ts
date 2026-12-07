import { tryDecimalToMicrosString } from '@/shared/writes';
import type { BuilderState, GoogleAdDraft, MetaAdDraft, MetaAdSetDraft } from './model';

export interface BuilderValidationIssue {
  step: 1 | 2 | 3 | 4;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface BuilderValidationReport {
  errors: BuilderValidationIssue[];
  warnings: BuilderValidationIssue[];
  valid: boolean;
  byStep: Record<1 | 2 | 3 | 4, BuilderValidationIssue[]>;
}

function isPositiveMoney(value: string): boolean {
  const micros = tryDecimalToMicrosString(value);
  return micros !== null && BigInt(micros) > 0n;
}

function isHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isYoutubeUrl(value: string): boolean {
  if (!isHttpUrl(value)) return false;
  try {
    const host = new URL(value.trim()).hostname.toLowerCase();
    return host.includes('youtube.com') || host.includes('youtu.be');
  } catch {
    return false;
  }
}

function validateGoogleAd(
  channelType: BuilderState['googleChannelType'],
  ad: GoogleAdDraft,
  groupLabel: string,
  adLabel: string,
  issues: BuilderValidationIssue[],
): void {
  const prefix = `${groupLabel} · ${adLabel}`;
  if (!isHttpUrl(ad.finalUrl)) {
    issues.push({
      step: 4,
      severity: 'error',
      code: 'GOOGLE_FINAL_URL_INVALID',
      message: `${prefix}: Enter a valid http(s) Final Landing URL.`,
    });
  }

  const headlines = ad.headlines.map((h) => h.trim()).filter(Boolean);
  const descriptions = ad.descriptions.map((d) => d.trim()).filter(Boolean);

  if (channelType === 'SEARCH') {
    if (headlines.length < 3 || headlines.length > 15) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'RSA_HEADLINE_COUNT',
        message: `${prefix}: Google Search RSA requires 3 to 15 non-empty headlines.`,
      });
    }
    if (headlines.some((h) => h.length > 30)) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'RSA_HEADLINE_TOO_LONG',
        message: `${prefix}: Every Google Search headline must be <= 30 characters.`,
      });
    }
    if (descriptions.length < 2 || descriptions.length > 4) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'RSA_DESCRIPTION_COUNT',
        message: `${prefix}: Google Search RSA requires 2 to 4 non-empty descriptions.`,
      });
    }
    if (descriptions.some((d) => d.length > 90)) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'RSA_DESCRIPTION_TOO_LONG',
        message: `${prefix}: Every Google Search description must be <= 90 characters.`,
      });
    }
  } else if (channelType === 'DISPLAY') {
    if (headlines.length < 1 || headlines.length > 5) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'DISPLAY_HEADLINE_COUNT',
        message: `${prefix}: Responsive Display Ads require 1 to 5 short headlines (<=30 chars).`,
      });
    }
    if (!ad.longHeadline.trim() || ad.longHeadline.trim().length > 90) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'DISPLAY_LONG_HEADLINE',
        message: `${prefix}: Responsive Display Ads require a Long Headline (1–90 chars).`,
      });
    }
    if (descriptions.length < 1 || descriptions.length > 5) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'DISPLAY_DESCRIPTION_COUNT',
        message: `${prefix}: Responsive Display Ads require 1 to 5 descriptions (<=90 chars).`,
      });
    }
    if (!ad.businessName.trim() || ad.businessName.trim().length > 25) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'DISPLAY_BUSINESS_NAME',
        message: `${prefix}: Responsive Display Ads require a Business Name (1–25 chars).`,
      });
    }
    if (ad.marketingImageAssetIds.length === 0 || ad.squareMarketingImageAssetIds.length === 0) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'DISPLAY_IMAGES_REQUIRED',
        message: `${prefix}: Attach at least 1 landscape and 1 square marketing image asset.`,
      });
    }
  } else if (channelType === 'PERFORMANCE_MAX') {
    if (headlines.length < 3 || descriptions.length < 2 || !ad.longHeadline.trim()) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'PMAX_TEXT_ASSETS',
        message: `${groupLabel}: Performance Max requires at least 3 headlines, 1 long headline, and 2 descriptions.`,
      });
    }
    if (!ad.businessName.trim()) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'PMAX_BUSINESS_NAME',
        message: `${groupLabel}: Performance Max requires a Business Name.`,
      });
    }
    if (ad.marketingImageAssetIds.length === 0 || ad.squareMarketingImageAssetIds.length === 0) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'PMAX_IMAGES_REQUIRED',
        message: `${groupLabel}: Performance Max requires at least 1 landscape and 1 square marketing image.`,
      });
    }
  } else if (channelType === 'VIDEO') {
    if (!isYoutubeUrl(ad.youtubeVideoUrl)) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'VIDEO_YOUTUBE_URL',
        message: `${prefix}: Enter a valid YouTube video URL (youtube.com or youtu.be).`,
      });
    }
    if (!headlines[0] || !descriptions[0]) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'VIDEO_COPY_REQUIRED',
        message: `${prefix}: Video ads require a headline and description.`,
      });
    }
  }
}

function validateMetaAd(
  ad: MetaAdDraft,
  adSet: MetaAdSetDraft,
  setLabel: string,
  adLabel: string,
  issues: BuilderValidationIssue[],
): void {
  if (ad.selectedCreativeId.trim()) return;
  const prefix = `${setLabel} · ${adLabel}`;

  if (!ad.primaryText.trim()) {
    issues.push({
      step: 4,
      severity: 'error',
      code: 'META_PRIMARY_TEXT_REQUIRED',
      message: `${prefix}: Primary Text is required for inline Meta creatives.`,
    });
  }
  if (ad.creativeType !== 'CAROUSEL' && !ad.headline.trim()) {
    issues.push({
      step: 4,
      severity: 'error',
      code: 'META_HEADLINE_REQUIRED',
      message: `${prefix}: Headline is required.`,
    });
  }
  if (!isHttpUrl(ad.linkUrl)) {
    issues.push({
      step: 4,
      severity: 'error',
      code: 'META_LINK_URL_INVALID',
      message: `${prefix}: Enter a valid http(s) Destination URL.`,
    });
  }

  if (ad.creativeType === 'IMAGE' || ad.creativeType === 'VIDEO') {
    if (!ad.mediaRef.trim()) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'META_MEDIA_REQUIRED',
        message: `${prefix}: Upload or select a ${ad.creativeType === 'VIDEO' ? 'video' : 'image'} asset (no placeholder fallback).`,
      });
    }
  } else if (ad.creativeType === 'CAROUSEL') {
    if (ad.carouselCards.length < 2 || ad.carouselCards.length > 10) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'META_CAROUSEL_COUNT',
        message: `${prefix}: Meta Carousel creatives require 2 to 10 cards.`,
      });
    }
    ad.carouselCards.forEach((card, idx) => {
      if (!card.headline.trim() || !card.mediaRef.trim() || !isHttpUrl(card.linkUrl || ad.linkUrl)) {
        issues.push({
          step: 4,
          severity: 'error',
          code: 'META_CAROUSEL_CARD_INVALID',
          message: `${prefix} Card ${idx + 1}: Headline, Destination URL, and Image asset are required.`,
        });
      }
    });
  } else if (ad.creativeType === 'DYNAMIC_CATALOG') {
    if (!ad.productSetId.trim() && !adSet.productSetId.trim()) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'META_PRODUCT_SET_REQUIRED',
        message: `${prefix}: Dynamic Catalog creatives require a Product Set ID.`,
      });
    }
  }
}

export function validateBuilderState(state: BuilderState): BuilderValidationReport {
  const issues: BuilderValidationIssue[] = [];
  const isMeta = state.platform === 'META';

  // Step 1: Foundation
  if (state.kind === 'CAMPAIGN' && !state.name.trim()) {
    issues.push({
      step: 1,
      severity: 'error',
      code: 'CAMPAIGN_NAME_REQUIRED',
      message: 'Campaign name is required.',
    });
  }
  if ((state.kind === 'AD_GROUP' || state.kind === 'AD') && !state.parentCampaignId.trim()) {
    issues.push({
      step: 1,
      severity: 'error',
      code: 'PARENT_CAMPAIGN_REQUIRED',
      message: 'Select a parent campaign.',
    });
  }
  if (state.kind === 'AD' && !state.parentAdGroupId.trim()) {
    issues.push({
      step: 1,
      severity: 'error',
      code: 'PARENT_GROUP_REQUIRED',
      message: `Select a parent ${state.platform === 'GOOGLE' ? 'Ad Group' : 'Ad Set'}.`,
    });
  }

  if (state.platform === 'GOOGLE' && state.kind === 'CAMPAIGN' && state.googleChannelType === 'SHOPPING') {
    if (!state.googleMerchantId.trim()) {
      issues.push({
        step: 1,
        severity: 'error',
        code: 'MERCHANT_ID_REQUIRED',
        message: 'Google Shopping campaigns require a Merchant Center ID.',
      });
    }
    const feedLabel = state.googleFeedLabel.trim().toUpperCase();
    if (feedLabel && !/^[A-Z0-9_-]{1,20}$/.test(feedLabel)) {
      issues.push({
        step: 1,
        severity: 'error',
        code: 'FEED_LABEL_INVALID',
        message: 'Use up to 20 uppercase letters, numbers, hyphens, or underscores in the feed label.',
      });
    }
  }

  if (isMeta && state.kind === 'CAMPAIGN') {
    const hasInlineAd = state.metaAdSets.some((s) => s.ads.some((a) => !a.selectedCreativeId.trim()));
    if (hasInlineAd && (!state.metaPageId.trim() || state.metaPageId.trim() === '0')) {
      issues.push({
        step: 1,
        severity: 'error',
        code: 'META_PAGE_ID_REQUIRED',
        message: 'Meta Ads with inline creatives require a Facebook Page ID (pageId).',
      });
    }
    if (state.metaAdvantagePlusShopping && !state.metaCatalogId.trim()) {
      issues.push({
        step: 1,
        severity: 'warning',
        code: 'META_CATALOG_RECOMMENDED',
        message: 'Advantage+ Shopping works best when linked to a Product Catalog.',
      });
    }
  }

  // Step 2: Budget & Bidding
  if (state.kind !== 'AD') {
    const isMetaAbo = isMeta && state.kind === 'CAMPAIGN' && state.metaAdSetBudgetMode === 'ABO' && !state.metaAdvantagePlusShopping;
    if (!isMetaAbo) {
      if (!isPositiveMoney(state.budgetAmount)) {
        issues.push({
          step: 2,
          severity: 'error',
          code: 'BUDGET_INVALID',
          message: 'Enter a positive decimal budget amount.',
        });
      }
      if (state.budgetKind === 'LIFETIME' && !state.endDate.trim()) {
        issues.push({
          step: 2,
          severity: 'error',
          code: 'LIFETIME_END_DATE_REQUIRED',
          message: 'Lifetime budgets require an End Date.',
        });
      }
    } else {
      state.metaAdSets.forEach((s, idx) => {
        if (!isPositiveMoney(s.budgetAmount)) {
          issues.push({
            step: 2,
            severity: 'error',
            code: 'ABO_SET_BUDGET_INVALID',
            message: `Ad Set #${idx + 1} (${s.name || 'Unnamed'}): Enter a positive ABO budget amount.`,
          });
        }
        if (s.budgetKind === 'LIFETIME' && !state.endDate.trim()) {
          issues.push({
            step: 2,
            severity: 'error',
            code: 'ABO_LIFETIME_END_DATE',
            message: `Ad Set #${idx + 1}: Lifetime budgets require a campaign End Date.`,
          });
        }
      });
    }

    state.adSchedule.forEach((win, idx) => {
      if (win.endHour <= win.startHour) {
        issues.push({
          step: 2,
          severity: 'error',
          code: 'SCHEDULE_WINDOW_INVALID',
          message: `Ad Schedule #${idx + 1}: End hour must be strictly greater than start hour.`,
        });
      }
    });

    if (state.platform === 'GOOGLE' && state.kind === 'CAMPAIGN') {
      if (state.biddingStrategy === 'TARGET_CPA' && !isPositiveMoney(state.targetCpa)) {
        issues.push({
          step: 2,
          severity: 'error',
          code: 'TARGET_CPA_REQUIRED',
          message: 'TARGET_CPA bidding requires a positive Target CPA amount.',
        });
      }
      if (state.biddingStrategy === 'TARGET_ROAS' && !/^\d+(\.\d{1,4})?$/.test(state.targetRoas.trim())) {
        issues.push({
          step: 2,
          severity: 'error',
          code: 'TARGET_ROAS_REQUIRED',
          message: 'TARGET_ROAS bidding requires a positive Target ROAS ratio (e.g. 3.5).',
        });
      }
    }

    if (
      isMeta &&
      (state.biddingStrategy === 'COST_CAP' || state.biddingStrategy === 'LOWEST_COST_WITH_BID_CAP')
    ) {
      state.metaAdSets.forEach((s, idx) => {
        if (!isPositiveMoney(s.bidAmount)) {
          issues.push({
            step: 2,
            severity: 'error',
            code: 'META_BID_CAP_REQUIRED',
            message: `Ad Set #${idx + 1}: ${state.biddingStrategy} requires a positive bid/cost cap.`,
          });
        }
      });
    }
  }

  // Step 3: Targeting & Groups
  if (state.kind !== 'AD') {
    if (state.platform === 'GOOGLE') {
      if (state.kind === 'CAMPAIGN' && state.geoTargets.length === 0) {
        issues.push({
          step: 3,
          severity: 'error',
          code: 'GOOGLE_GEO_REQUIRED',
          message: 'Specify at least one 2-letter country geo target (e.g. BD).',
        });
      }
      state.googleAdGroups.forEach((ag, idx) => {
        if (!ag.name.trim()) {
          issues.push({
            step: 3,
            severity: 'error',
            code: 'GOOGLE_GROUP_NAME_REQUIRED',
            message: `Ad Group #${idx + 1}: Name is required.`,
          });
        }
        if (
          state.googleChannelType === 'SEARCH' &&
          ag.keywords.filter((k) => k.text.trim().length > 0).length === 0
        ) {
          issues.push({
            step: 3,
            severity: 'warning',
            code: 'SEARCH_NO_KEYWORDS',
            message: `Ad Group #${idx + 1} (${ag.name || 'Unnamed'}): No target keywords added.`,
          });
        }
      });
    } else {
      state.metaAdSets.forEach((s, idx) => {
        const label = `Ad Set #${idx + 1} (${s.name || 'Unnamed'})`;
        if (!s.name.trim()) {
          issues.push({
            step: 3,
            severity: 'error',
            code: 'META_ADSET_NAME_REQUIRED',
            message: `Ad Set #${idx + 1}: Name is required.`,
          });
        }
        if (s.ageMin < 13 || s.ageMax > 65 || s.ageMax < s.ageMin) {
          issues.push({
            step: 3,
            severity: 'error',
            code: 'META_AGE_RANGE_INVALID',
            message: `${label}: Age range must be between 13 and 65 with Max >= Min.`,
          });
        }
        if (s.geoTargets.length === 0 && s.customAudienceIds.length === 0) {
          issues.push({
            step: 3,
            severity: 'error',
            code: 'META_GEO_OR_AUDIENCE_REQUIRED',
            message: `${label}: Add at least one country code or Custom Audience.`,
          });
        }
        if (
          s.optimizationGoal === 'OFFSITE_CONVERSIONS' &&
          !s.pixelId.trim() &&
          !s.productSetId.trim()
        ) {
          issues.push({
            step: 3,
            severity: 'error',
            code: 'META_PROMOTED_OBJECT_REQUIRED',
            message: `${label}: Select a Meta Pixel and conversion event in Foundation, or enter the ad set’s product set ID for catalog ads.`,
          });
        }
      });
    }
  }

  // Step 4: Ads & Creatives
  if (state.kind === 'AD') {
    const selectedCreativeId =
      state.platform === 'GOOGLE'
        ? state.googleAdGroups[0]?.ads[0]?.selectedCreativeId
        : state.metaAdSets[0]?.ads[0]?.selectedCreativeId;
    if (!selectedCreativeId?.trim()) {
      issues.push({
        step: 4,
        severity: 'error',
        code: 'STANDALONE_CREATIVE_REQUIRED',
        message: 'Select a Creative Asset from your library for this standalone ad.',
      });
    }
  } else if (state.kind === 'CAMPAIGN') {
    if (state.platform === 'GOOGLE') {
      state.googleAdGroups.forEach((ag, gIdx) => {
        const gLabel = `Ad Group #${gIdx + 1} (${ag.name || 'Unnamed'})`;
        if (ag.ads.length === 0) {
          issues.push({
            step: 4,
            severity: 'error',
            code: 'GOOGLE_AD_REQUIRED',
            message: `${gLabel}: Add at least one ad.`,
          });
        }
        ag.ads.forEach((ad, aIdx) => {
          validateGoogleAd(state.googleChannelType, ad, gLabel, `Ad #${aIdx + 1}`, issues);
        });
      });
    } else {
      state.metaAdSets.forEach((s, sIdx) => {
        const sLabel = `Ad Set #${sIdx + 1} (${s.name || 'Unnamed'})`;
        if (s.ads.length === 0) {
          issues.push({
            step: 4,
            severity: 'error',
            code: 'META_AD_REQUIRED',
            message: `${sLabel}: Add at least one ad.`,
          });
        }
        s.ads.forEach((ad, aIdx) => {
          validateMetaAd(ad, s, sLabel, `Ad #${aIdx + 1}`, issues);
        });
      });
    }
  }

  const byStep: Record<1 | 2 | 3 | 4, BuilderValidationIssue[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
  };
  const errors: BuilderValidationIssue[] = [];
  const warnings: BuilderValidationIssue[] = [];

  for (const issue of issues) {
    byStep[issue.step].push(issue);
    if (issue.severity === 'error') {
      errors.push(issue);
    } else {
      warnings.push(issue);
    }
  }

  return {
    errors,
    warnings,
    valid: errors.length === 0,
    byStep,
  };
}
