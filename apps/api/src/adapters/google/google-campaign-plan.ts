import { TransientError } from '../../common/errors/adpilot.error';
import { KeywordInput, PublishedCampaignTree } from '../../domain';

export type GoogleMutationResults = ReadonlyArray<Record<string, { resourceName?: string }>>;
type ResourceId = (results: GoogleMutationResults) => string;
type PendingGroup = (results: GoogleMutationResults) => PublishedCampaignTree['adGroups'][number];

export function records(input: unknown): Record<string, unknown>[] {
  return Array.isArray(input)
    ? input.filter(
        (item): item is Record<string, unknown> => item !== null && typeof item === 'object',
      )
    : [];
}

function strings(input: unknown): string[] {
  return Array.isArray(input)
    ? input.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

function keywords(input: unknown): KeywordInput[] {
  return records(input).flatMap((item) => {
    const text = String(item['text'] ?? '').trim();
    if (!text) return [];
    const rawMatchType = item['matchType'];
    const matchType =
      rawMatchType === 'EXACT' || rawMatchType === 'PHRASE' ? rawMatchType : 'BROAD';
    return [{ text, matchType }];
  });
}

export function requireResourceName(name: string | undefined): string {
  if (!name || !name.includes('/')) {
    throw new TransientError(
      'Google Ads returned no resource name. Check the provider before retrying.',
    );
  }
  return name;
}

export class GoogleCampaignPlan {
  readonly operations: Array<Record<string, unknown>> = [];
  private readonly groups: PendingGroup[] = [];
  private readonly negatives: Array<
    (results: GoogleMutationResults) => PublishedCampaignTree['negativeKeywords'][number]
  > = [];
  private readonly negativeKeys = new Set<string>();
  private nextTemporaryId = -1;

  constructor(private readonly customer: string) {}

  addOperation(type: string, operation: Record<string, unknown>): ResourceId {
    const index = this.operations.length;
    this.operations.push({ [`${type}Operation`]: operation });
    return (results) =>
      requireResourceName(results[index]?.[`${type}Result`]?.resourceName).split('/').pop()!;
  }

  create(type: string, resource: Record<string, unknown>): ResourceId {
    return this.addOperation(type, { create: resource });
  }

  createResource(
    path: string,
    type: string,
    resource: Record<string, unknown>,
  ): [string, ResourceId] {
    const name = `${this.customer}/${path}/${this.nextTemporaryId--}`;
    return [name, this.create(type, { ...resource, resourceName: name })];
  }

  assetName(id: string): string {
    return id.startsWith('customers/') ? id : `${this.customer}/assets/${id}`;
  }

  addSearchGroups(campaign: string, groups: ReadonlyArray<Record<string, unknown>>): void {
    for (const group of groups) {
      const name = String(group['name'] ?? 'Ad Group');
      const bid = group['bidAmountMicros'];
      const bidAmountMicros =
        typeof bid === 'string' || typeof bid === 'bigint' ? BigInt(bid) : null;
      const [adGroup, groupId] = this.createResource('adGroups', 'adGroup', {
        name,
        campaign,
        type: 'SEARCH_STANDARD',
        status: 'PAUSED',
        ...(bidAmountMicros !== null ? { cpcBidMicros: bidAmountMicros.toString() } : {}),
      });
      const ads = records(group['ads']).map((ad) => this.addSearchAd(adGroup, name, ad));
      const groupKeywords = keywords(group['keywords']).map((keyword) => {
        const id = this.create('adGroupCriterion', { adGroup, status: 'ENABLED', keyword });
        return (results: GoogleMutationResults) => ({ ...keyword, externalId: id(results) });
      });
      for (const keyword of keywords(group['negativeKeywords'])) {
        const key = JSON.stringify([keyword.text.toLowerCase(), keyword.matchType]);
        if (this.negativeKeys.has(key)) continue;
        this.negativeKeys.add(key);
        const id = this.create('campaignCriterion', { campaign, negative: true, keyword });
        this.negatives.push((results) => ({
          ...keyword,
          externalId: id(results),
          source: 'manual',
        }));
      }
      this.groups.push((results) => ({
        externalId: groupId(results),
        name,
        bidAmountMicros,
        ads: ads.map((build) => build(results)),
        keywords: groupKeywords.map((build) => build(results)),
      }));
    }
  }

  private addSearchAd(adGroup: string, groupName: string, ad: Record<string, unknown>) {
    const name = String(ad['name'] ?? `${groupName} Ad`);
    const finalUrl = String(ad['finalUrl'] ?? '');
    const headlines = strings(ad['headlines']);
    const descriptions = strings(ad['descriptions']);
    const id = this.create('adGroupAd', {
      adGroup,
      status: 'PAUSED',
      ad: {
        finalUrls: [finalUrl],
        responsiveSearchAd: {
          headlines: headlines.map((text) => ({ text })),
          descriptions: descriptions.map((text) => ({ text })),
        },
      },
    });
    return (
      results: GoogleMutationResults,
    ): PublishedCampaignTree['adGroups'][number]['ads'][number] => {
      const externalId = id(results);
      return {
        externalId,
        name,
        creative: {
          externalId: `google-cr-${externalId}`,
          type: 'RSA',
          name,
          headline: headlines[0] ?? null,
          body: descriptions[0] ?? null,
          landingUrl: finalUrl,
          assets: headlines.map((text) => ({ text, pinned: null, performanceLabel: 'GOOD' })),
        },
      };
    };
  }

  addPerformanceMaxGroups(
    campaign: string,
    groups: ReadonlyArray<Record<string, unknown>>,
    brandGuidelinesEnabled: boolean,
  ): void {
    for (const group of groups) {
      const name = String(group['name'] ?? 'PMax Asset Group');
      const [assetGroup, id] = this.createResource('assetGroups', 'assetGroup', {
        name,
        campaign,
        status: 'PAUSED',
        finalUrls: [String(group['finalUrl'] ?? '')],
      });
      const links: Array<{ asset: string; fieldType: string }> = [];
      const textFields = [
        ['headlines', 'HEADLINE'],
        ['longHeadlines', 'LONG_HEADLINE'],
        ['descriptions', 'DESCRIPTION'],
      ] as const;
      for (const [key, fieldType] of textFields) {
        for (const text of strings(group[key])) {
          const [asset] = this.createResource('assets', 'asset', { textAsset: { text } });
          links.push({ asset, fieldType });
        }
      }
      const businessName = group['businessName'];
      if (!brandGuidelinesEnabled && typeof businessName === 'string' && businessName.trim()) {
        const [asset] = this.createResource('assets', 'asset', {
          textAsset: { text: businessName },
        });
        links.push({ asset, fieldType: 'BUSINESS_NAME' });
      }

      const imageFields = [
        ['marketingImageAssetIds', 'MARKETING_IMAGE'],
        ['squareMarketingImageAssetIds', 'SQUARE_MARKETING_IMAGE'],
        ['youtubeVideoAssetIds', 'YOUTUBE_VIDEO'],
        ...(!brandGuidelinesEnabled ? [['logoAssetIds', 'LOGO']] : []),
      ];
      for (const [key, fieldType] of imageFields) {
        if (!key || !fieldType) continue;
        for (const assetId of strings(group[key])) {
          links.push({ asset: this.assetName(assetId), fieldType });
        }
      }
      for (const video of strings(group['youtubeVideoUrls'])) {
        const youtubeVideoId = video.match(/(?:^|[=/])([A-Za-z0-9_-]{11})(?:[?&#/]|$)/)?.[1];
        if (!youtubeVideoId) continue;
        const [asset] = this.createResource('assets', 'asset', {
          youtubeVideoAsset: { youtubeVideoId },
        });
        links.push({ asset, fieldType: 'YOUTUBE_VIDEO' });
      }
      for (const link of links) {
        this.create('assetGroupAsset', { assetGroup, ...link });
      }

      const signal = records([group['audienceSignal']])[0];
      if (typeof signal?.['audienceId'] === 'string' && signal['audienceId'].trim()) {
        this.create('assetGroupSignal', {
          assetGroup,
          audience: { audience: `${this.customer}/audiences/${signal['audienceId']}` },
        });
      }
      for (const text of strings(signal?.['searchThemes'])) {
        this.create('assetGroupSignal', { assetGroup, searchTheme: { text } });
      }
      this.groups.push((results) => ({
        externalId: id(results),
        name,
        platformConfig: {
          assetGroup: true,
          brandGuidelinesEnabled,
          linkedAssetsCount: links.length,
          audienceSignal: signal ?? null,
        },
        ads: [],
        keywords: [],
      }));
    }
  }

  toPublishedTree(
    campaignExternalId: string,
    results: GoogleMutationResults,
  ): PublishedCampaignTree {
    return {
      campaignExternalId,
      adGroups: this.groups.map((build) => build(results)),
      negativeKeywords: this.negatives.map((build) => build(results)),
    };
  }
}
