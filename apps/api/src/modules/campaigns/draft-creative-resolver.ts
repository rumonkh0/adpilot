import { Creative } from '@prisma/client';
import { CampaignsRepository } from './campaigns.repository';

export function toCreativePayload(cr: Creative, pageIdOverride: unknown): Record<string, unknown> {
  return {
    type: cr.type,
    name: cr.name,
    headline: cr.headline,
    primaryText: cr.body,
    body: cr.body,
    callToAction: cr.callToAction,
    linkUrl: cr.landingUrl,
    landingUrl: cr.landingUrl,
    mediaRef: cr.mediaUrl,
    mediaUrl: cr.mediaUrl,
    pageId: pageIdOverride,
    cards: Array.isArray(cr.assets) ? cr.assets : undefined,
  };
}

/**
 * Resolves a top-level DB `creativeId` reference on standalone AD payloads.
 */
export async function resolveAdCreativeInPayload(
  repo: CampaignsRepository,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const creativeId = typeof payload['creativeId'] === 'string' ? payload['creativeId'] : '';
  if (!creativeId || payload['creativeExternalId'] || payload['creative']) {
    return payload;
  }
  const cr = await repo.findCreativeById(creativeId);
  if (!cr) return payload;
  if (cr.externalId) {
    return { ...payload, creativeExternalId: cr.externalId };
  }
  return { ...payload, creative: toCreativePayload(cr, payload['pageId']) };
}

/**
 * Resolves DB `creativeId` references in nested campaign drafts (`adSets`/`adGroups`)
 * into `creativeExternalId` or inline `creative` specs before platform validation/publish.
 */
export async function resolveNestedCreativesInPayload(
  repo: CampaignsRepository,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const creativeIds = new Set<string>();
  for (const key of ['adSets', 'adGroups'] as const) {
    const groups = payload[key];
    if (!Array.isArray(groups)) continue;
    for (const rawGrp of groups) {
      if (typeof rawGrp !== 'object' || rawGrp === null) continue;
      const ads = (rawGrp as Record<string, unknown>)['ads'];
      if (!Array.isArray(ads)) continue;
      for (const rawAd of ads) {
        if (typeof rawAd !== 'object' || rawAd === null) continue;
        const adObj = rawAd as Record<string, unknown>;
        if (
          typeof adObj['creativeId'] === 'string' &&
          !adObj['creativeExternalId'] &&
          !adObj['creative']
        ) {
          creativeIds.add(adObj['creativeId']);
        }
      }
    }
  }

  if (creativeIds.size === 0) {
    return payload;
  }

  const found = await repo.findCreativesByIds(Array.from(creativeIds));
  const byId = new Map(found.map((c) => [c.id, c]));
  const next = { ...payload };

  for (const key of ['adSets', 'adGroups'] as const) {
    const groups = next[key];
    if (!Array.isArray(groups)) continue;
    next[key] = groups.map((rawGrp) => {
      if (typeof rawGrp !== 'object' || rawGrp === null) return rawGrp;
      const grp = rawGrp as Record<string, unknown>;
      const ads = grp['ads'];
      if (!Array.isArray(ads)) return rawGrp;
      return {
        ...grp,
        ads: ads.map((rawAd) => {
          if (typeof rawAd !== 'object' || rawAd === null) return rawAd;
          const adObj = rawAd as Record<string, unknown>;
          const creativeId = typeof adObj['creativeId'] === 'string' ? adObj['creativeId'] : '';
          if (!creativeId || adObj['creativeExternalId'] || adObj['creative']) {
            return rawAd;
          }
          const cr = byId.get(creativeId);
          if (!cr) return rawAd;
          if (cr.externalId) {
            return { ...adObj, creativeExternalId: cr.externalId };
          }
          return {
            ...adObj,
            creative: toCreativePayload(cr, adObj['pageId'] ?? payload['pageId']),
          };
        }),
      };
    });
  }

  return next;
}
