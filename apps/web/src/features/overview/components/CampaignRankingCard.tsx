import type { OverviewResponse } from '@adpilot/shared';
import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';
import { useRightPanel } from '@/core/workspace';
import { PlatformBadge, SectionCard } from '@/shared/patterns';
import { Button } from '@/shared/ui';
import { fmtRoas } from '@/shared/utils/format';

type RankedCampaign = OverviewResponse['topCampaigns'][number];

export function CampaignRankingCard({
  topCampaigns,
  bottomCampaigns,
}: {
  topCampaigns: RankedCampaign[];
  bottomCampaigns: RankedCampaign[];
}): React.ReactElement {
  const { openPanel, closePanel } = useRightPanel();

  const inspectCampaign = (item: RankedCampaign, tier: 'Top Performer' | 'Underperforming') => {
    openPanel({
      title: item.name,
      subtitle: `Campaign ID: ${item.campaignId}`,
      badge: tier,
      content: (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3">
            <PlatformBadge platform={item.platform} />
            <div className="text-right">
              <div className="text-[11px] text-muted-foreground">Period ROAS</div>
              <div className="text-lg font-semibold tabular-nums">{fmtRoas(item.roas)}</div>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Open the full campaign view to inspect daily performance trends, ad groups/ad sets, and
            keyword controls.
          </p>

          <Button asChild className="w-full" size="sm" onClick={closePanel}>
            <Link to={`/campaigns/${item.campaignId}`}>
              Open Campaign Detail
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ),
    });
  };

  return (
    <SectionCard
      title="Campaign Leaders & Laggards"
      description="Click any campaign to inspect or jump to drill-down"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>Top ROAS</span>
          </div>
          <div className="divide-y divide-border rounded-md border border-border">
            {topCampaigns.length === 0 ? (
              <div className="px-3 py-4 text-xs text-muted-foreground">No active winners yet.</div>
            ) : (
              topCampaigns.map((c) => (
                <button
                  key={c.campaignId}
                  type="button"
                  onClick={() => inspectCampaign(c, 'Top Performer')}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="truncate font-medium text-foreground">{c.name}</div>
                    <PlatformBadge platform={c.platform} />
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-emerald-500">
                    {fmtRoas(c.roas)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-500">
            <TrendingDown className="h-3.5 w-3.5" />
            <span>Needs Attention</span>
          </div>
          <div className="divide-y divide-border rounded-md border border-border">
            {bottomCampaigns.length === 0 ? (
              <div className="px-3 py-4 text-xs text-muted-foreground">No flagged laggards.</div>
            ) : (
              bottomCampaigns.map((c) => (
                <button
                  key={c.campaignId}
                  type="button"
                  onClick={() => inspectCampaign(c, 'Underperforming')}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="truncate font-medium text-foreground">{c.name}</div>
                    <PlatformBadge platform={c.platform} />
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-rose-500">
                    {fmtRoas(c.roas)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
