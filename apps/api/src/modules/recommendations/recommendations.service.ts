import { createHash } from 'crypto';
import {
  CreateDraftFromRecommendationResponse,
  DbMode,
  formatMoney,
  Platform,
  RecommendationCategory,
  RecommendationItem,
  RecommendationsQuery,
  RecommendationsResponse,
} from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateUtc } from '../../common/dates/date.utils';
import { NotFoundError, ValidationError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { computeRoas, roundTo } from '../analytics/analytics.math';
import { AnalyticsService } from '../analytics/analytics.service';
import { Phase2AnalyticsRepository } from '../analytics/phase2-analytics.repository';
import { Phase2AnalyticsService } from '../analytics/phase2-analytics.service';
import { AuditService } from '../audit/audit.service';
import { CampaignsService } from '../campaigns/campaigns.service';

function makeRecommendationId(category: RecommendationCategory, targetKey: string): string {
  const hash = createHash('sha256').update(`${category}:${targetKey}`).digest('hex').slice(0, 16);
  return `rec_${hash}`;
}

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analyticsService: AnalyticsService,
    private readonly phase2Service: Phase2AnalyticsService,
    private readonly phase2Repo: Phase2AnalyticsRepository,
    private readonly campaignsService: CampaignsService,
    private readonly auditService: AuditService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  private async resolveDateWindow(query: RecommendationsQuery): Promise<{ from: string; to: string }> {
    if (query.from && query.to) {
      return { from: query.from, to: query.to };
    }

    const latest = await this.prisma.metricDaily.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    const to = query.to ?? (latest ? formatIsoDateUtc(latest.date) : addDaysUtc(formatIsoDateUtc(new Date()), -1));
    const from = query.from ?? addDaysUtc(to, -29);
    return { from, to };
  }

  async listRecommendations(query: RecommendationsQuery): Promise<RecommendationsResponse> {
    const { from, to } = await this.resolveDateWindow(query);
    const items: RecommendationItem[] = [];

    // 1. BUDGET_REALLOCATION: Budget-limited campaigns with strong ROAS (>= 2.0x)
    const campaigns = await this.prisma.campaign.findMany({
      where: {
        status: 'ACTIVE',
        ...(query.platform ? { platform: query.platform } : {}),
        ...(query.accountId ? { accountId: query.accountId } : {}),
      },
      include: { account: { select: { id: true, currency: true } } },
    });

    if (campaigns.length > 0) {
      const cmpIds = campaigns.map((c) => c.id);
      const metrics = await this.prisma.metricDaily.findMany({
        where: {
          entityType: 'CAMPAIGN',
          entityId: { in: cmpIds },
          date: {
            gte: new Date(`${from}T00:00:00.000Z`),
            lte: new Date(`${to}T00:00:00.000Z`),
          },
        },
      });

      const aggByCmp = new Map<
        string,
        { costMicros: bigint; valueMicros: bigint; lostBudgetSum: number; imprWeight: number }
      >();
      for (const m of metrics) {
        const agg = aggByCmp.get(m.entityId) ?? {
          costMicros: 0n,
          valueMicros: 0n,
          lostBudgetSum: 0,
          imprWeight: 0,
        };
        agg.costMicros += m.costMicros;
        agg.valueMicros += m.conversionValueMicros;
        if (m.lostIsBudget !== null) {
          const w = Math.max(1, m.impressions);
          agg.lostBudgetSum += Number(m.lostIsBudget) * w;
          agg.imprWeight += w;
        }
        aggByCmp.set(m.entityId, agg);
      }

      for (const cmp of campaigns) {
        if (!cmp.dailyBudgetMicros || cmp.dailyBudgetMicros <= 0n) continue;
        const agg = aggByCmp.get(cmp.id);
        if (!agg || agg.costMicros <= 0n) continue;

        const roas = computeRoas(agg.valueMicros, agg.costMicros) ?? 0;
        const avgLostBudget = agg.imprWeight > 0 ? agg.lostBudgetSum / agg.imprWeight : 0;

        if (avgLostBudget >= 0.15 && roas >= 2.0) {
          const proposedMicros = (cmp.dailyBudgetMicros * 115n) / 100n;
          const currency = cmp.account.currency;
          items.push({
            id: makeRecommendationId('BUDGET_REALLOCATION', cmp.id),
            category: 'BUDGET_REALLOCATION',
            priority: avgLostBudget >= 0.25 ? 'HIGH' : 'MEDIUM',
            platform: cmp.platform as Platform,
            accountId: cmp.accountId,
            targetEntityType: 'CAMPAIGN',
            targetEntityId: cmp.id,
            title: `Increase daily budget by 15% on ${cmp.name}`,
            rationale: `Losing ${Math.round(avgLostBudget * 100)}% impression share due to budget while maintaining ${roundTo(roas, 2)}x ROAS.`,
            expectedImpact: `Capture additional high-intent demand with daily budget ${formatMoney(cmp.dailyBudgetMicros, currency)} -> ${formatMoney(proposedMicros, currency)} (within ±20% guardrail).`,
            metrics: {
              roas: roundTo(roas, 2),
              lostIsBudget: roundTo(avgLostBudget, 4),
              currentDailyBudgetMicros: cmp.dailyBudgetMicros.toString(),
              proposedDailyBudgetMicros: proposedMicros.toString(),
              currency,
            },
            suggestedDraftKind: 'BUDGET_CHANGE',
            suggestedPayload: {
              campaignId: cmp.id,
              name: `Scale ${cmp.name} (+15%)`,
              dailyBudgetMicros: proposedMicros.toString(),
              currency,
              reason: `AI Recommendation: lost ${Math.round(avgLostBudget * 100)}% IS due to budget at ${roundTo(roas, 2)}x ROAS`,
            },
          });
        }
      }
    }

    // 2. NEGATIVE_KEYWORD_WASTE: High-spend zero-conversion Google search terms
    if (!query.platform || query.platform === 'GOOGLE') {
      const wasteRes = await this.analyticsService.getSearchTerms({
        from,
        to,
        compareTo: 'none',
        platform: 'GOOGLE',
        accountId: query.accountId,
        wasteOnly: true,
        minCostMicros: '5000000',
        limit: 15,
      });

      const wasteByCmp = new Map<
        string,
        { totalMicros: bigint; terms: Array<{ text: string; matchType: string }> }
      >();

      for (const row of wasteRes.data) {
        const entry = wasteByCmp.get(row.campaignId) ?? {
          totalMicros: 0n,
          terms: [] as Array<{ text: string; matchType: string }>,
        };
        entry.totalMicros += BigInt(row.costMicros);
        entry.terms.push({
          text: row.suggestedNegative?.text ?? row.term,
          matchType: row.suggestedNegative?.matchType ?? 'PHRASE',
        });
        wasteByCmp.set(row.campaignId, entry);
      }

      if (wasteByCmp.size > 0) {
        const cmpMeta = await this.prisma.campaign.findMany({
          where: { id: { in: Array.from(wasteByCmp.keys()) } },
          select: { id: true, name: true, accountId: true, account: { select: { currency: true } } },
        });
        const metaMap = new Map(cmpMeta.map((c) => [c.id, c]));

        for (const [campaignId, info] of wasteByCmp.entries()) {
          const meta = metaMap.get(campaignId);
          if (!meta) continue;
          const currency = meta.account.currency;
          const topTerms = info.terms.slice(0, 5);
          items.push({
            id: makeRecommendationId('NEGATIVE_KEYWORD_WASTE', campaignId),
            category: 'NEGATIVE_KEYWORD_WASTE',
            priority: 'HIGH',
            platform: 'GOOGLE',
            accountId: meta.accountId,
            targetEntityType: 'CAMPAIGN',
            targetEntityId: campaignId,
            title: `Block ${topTerms.length} wasted search term(s) in ${meta.name}`,
            rationale: `Spent ${formatMoney(info.totalMicros, currency)} with 0 conversions on irrelevant search terms (${topTerms.map((t) => `"${t.text}"`).join(', ')}).`,
            expectedImpact: `Eliminate ~${formatMoney(info.totalMicros, currency)} in recurring non-converting spend.`,
            metrics: {
              wastedCostMicros: info.totalMicros.toString(),
              currency,
              termCount: info.terms.length,
            },
            suggestedDraftKind: 'STATUS_CHANGE',
            suggestedPayload: {
              campaignId,
              action: 'ADD_NEGATIVE_KEYWORDS',
              keywords: topTerms,
              source: 'search_term_report',
            },
          });
        }
      }
    }

    // 3. CREATIVE_FATIGUE_PAUSE: Fatiguing Meta creatives (rising frequency + falling CTR)
    if (!query.platform || query.platform === 'META') {
      const fatigueRes = await this.analyticsService.getCreativeFatigue({
        from,
        to,
        compareTo: 'none',
        platform: 'META',
        accountId: query.accountId,
      });

      if (fatigueRes.data.length > 0) {
        const creativeIds = fatigueRes.data.map((f) => f.creativeId);
        const ads = await this.prisma.ad.findMany({
          where: { creativeId: { in: creativeIds }, status: 'ACTIVE' },
          include: {
            adGroup: { include: { campaign: { select: { accountId: true } } } },
          },
        });
        const adByCreative = new Map(ads.map((a) => [a.creativeId!, a]));

        for (const f of fatigueRes.data) {
          const linkedAd = adByCreative.get(f.creativeId);
          if (!linkedAd) continue;
          const ctrDropPct =
            f.ctr.start > 0 ? Math.max(0, Math.round(((f.ctr.start - f.ctr.end) / f.ctr.start) * 100)) : 0;

          items.push({
            id: makeRecommendationId('CREATIVE_FATIGUE_PAUSE', linkedAd.id),
            category: 'CREATIVE_FATIGUE_PAUSE',
            priority: f.severity === 'CRITICAL' || ctrDropPct >= 35 ? 'HIGH' : 'MEDIUM',
            platform: 'META',
            accountId: linkedAd.adGroup.campaign.accountId,
            targetEntityType: 'AD',
            targetEntityId: linkedAd.id,
            title: `Pause fatigued Meta ad "${linkedAd.name}" and rotate creative`,
            rationale: `Creative "${f.name}" reached frequency ${f.frequency.end} with CTR dropping ${ctrDropPct}% over the period.`,
            expectedImpact: 'Prevent further CPA inflation by pausing fatigued ad and shifting delivery to fresh hooks.',
            metrics: {
              creativeId: f.creativeId,
              frequencyStart: f.frequency.start,
              frequencyEnd: f.frequency.end,
              ctrDropPct,
              estimatedWasteMicros: f.estimatedWasteMicros,
            },
            suggestedDraftKind: 'STATUS_CHANGE',
            suggestedPayload: {
              adId: linkedAd.id,
              creativeId: f.creativeId,
              status: 'PAUSED',
              reason: `AI Recommendation: creative fatigue (${ctrDropPct}% CTR drop at frequency ${f.frequency.end})`,
            },
          });
        }
      }
    }

    // 4. SEO_CANNIBALIZATION: #1-#2 organic rank terms also incurring paid Google Ads spend
    if (!query.platform || query.platform === 'GOOGLE') {
      const seoRes = await this.phase2Service.getSeoKeywords({
        from,
        to,
        paidOverlapOnly: true,
        limit: 20,
      });
      const paidInfoMap = await this.phase2Repo.findActivePaidKeywordsWithSpend(from, to);

      for (const row of seoRes.data) {
        if (row.opportunityTag !== 'CANNIBALIZATION_RISK') continue;
        const paidInfo = paidInfoMap.get(row.query);
        if (!paidInfo) continue;
        if (query.accountId && paidInfo.accountId !== query.accountId) continue;

        items.push({
          id: makeRecommendationId('SEO_CANNIBALIZATION', `${paidInfo.campaignId}:${row.query}`),
          category: 'SEO_CANNIBALIZATION',
          priority: 'MEDIUM',
          platform: 'GOOGLE',
          accountId: paidInfo.accountId,
          targetEntityType: 'KEYWORD',
          targetEntityId: row.query,
          title: `Review paid spend on #${row.avgPosition} organic query "${row.query}"`,
          rationale: `Already ranking at position ${row.avgPosition} organically (${row.clicks} organic clicks) while actively bidding in ${row.paidCampaignNames.join(', ')}.`,
          expectedImpact: 'Reallocate cannibalized brand/core spend into non-brand growth queries.',
          metrics: {
            query: row.query,
            organicClicks: row.clicks,
            avgPosition: row.avgPosition,
            paidCostMicros: row.paidCostMicros,
          },
          suggestedDraftKind: 'STATUS_CHANGE',
          suggestedPayload: {
            campaignId: paidInfo.campaignId,
            keywordText: row.query,
            status: 'PAUSED',
            reason: `AI Recommendation: organic rank #${row.avgPosition} cannibalization test`,
          },
        });
      }
    }

    // 5. FUNNEL_DROP_OFF: Severe Checkout -> Purchase leakage from GA4 funnel
    const dropOffs = await this.phase2Service.getFunnelDropOffSegments(from, to);
    for (const seg of dropOffs.slice(0, 3)) {
      const dropPct = Math.round(seg.dropOffRate * 100);
      const segPlatform: Platform | null =
        seg.source === 'google_ads' ? 'GOOGLE' : seg.source === 'meta_ads' ? 'META' : null;
      if (query.platform && segPlatform !== query.platform) continue;

      items.push({
        id: makeRecommendationId(
          'FUNNEL_DROP_OFF',
          `${seg.source}|${seg.device}|${seg.landingPage}`,
        ),
        category: 'FUNNEL_DROP_OFF',
        priority: dropPct >= 70 ? 'HIGH' : 'MEDIUM',
        platform: segPlatform,
        accountId: null,
        targetEntityType: 'LANDING_PAGE',
        targetEntityId: seg.landingPage,
        title: `Fix ${dropPct}% checkout drop-off on ${seg.landingPage} (${seg.device} / ${seg.source})`,
        rationale: `${seg.checkouts} visitors started checkout on ${seg.device} from ${seg.source}, but only ${seg.purchases} completed purchase (${dropPct}% drop-off).`,
        expectedImpact: 'Fixing mobile checkout UX/speed directly raises ROAS across all campaigns sending traffic here.',
        metrics: {
          source: seg.source,
          device: seg.device,
          landingPage: seg.landingPage,
          checkouts: seg.checkouts,
          purchases: seg.purchases,
          dropOffRate: seg.dropOffRate,
        },
        suggestedDraftKind: null,
        suggestedPayload: null,
      });
    }

    const filtered = query.category ? items.filter((i) => i.category === query.category) : items;

    const priorityRank: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    filtered.sort(
      (a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9),
    );

    return {
      from,
      to,
      generatedAt: new Date().toISOString(),
      engine: 'DETERMINISTIC_RULES_V1',
      data: filtered,
    };
  }

  /**
   * Converts a deterministic recommendation into a standard guarded `Draft` in `DRAFT` state.
   * Never bypasses validation, guardrails, approval, PAUSED-first publish, or audit_log.
   */
  async createDraftFromRecommendation(
    recommendationId: string,
    query: RecommendationsQuery,
    ctx: RequestContext,
  ): Promise<CreateDraftFromRecommendationResponse> {
    const list = await this.listRecommendations(query);
    const rec = list.data.find((r) => r.id === recommendationId);
    if (!rec) {
      throw new NotFoundError(`Recommendation ${recommendationId} was not found for this window.`);
    }
    if (!rec.suggestedDraftKind || !rec.suggestedPayload || !rec.accountId) {
      throw new ValidationError(
        `Recommendation ${recommendationId} (${rec.category}) is advisory-only and cannot be converted into an ad-platform Draft.`,
      );
    }

    const draft = await this.campaignsService.createDraft(
      {
        accountId: rec.accountId,
        kind: rec.suggestedDraftKind,
        payload: {
          ...rec.suggestedPayload,
          sourceRecommendationId: rec.id,
          sourceRecommendationCategory: rec.category,
        },
      },
      ctx,
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'recommendation.create_draft',
      entityType: 'DRAFT',
      entityId: draft.id,
      platform: rec.platform,
      mode: this.envConfig.MODE.toUpperCase() as DbMode,
      outcome: 'SUCCESS',
      after: {
        recommendationId: rec.id,
        category: rec.category,
        draftId: draft.id,
        draftKind: draft.kind,
      },
      draftId: draft.id,
    });

    return {
      recommendationId: rec.id,
      draft,
    };
  }
}
