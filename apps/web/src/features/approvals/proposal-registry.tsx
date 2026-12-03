import type { DraftKind, RecommendationCategory } from '@adpilot/shared';
import React from 'react';
import { Badge } from '@/shared/ui';
import { fmtMoney } from '@/shared/utils/format';

function getStr(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key];
  return typeof val === 'string' && val.length > 0 ? val : null;
}

function getArray(obj: Record<string, unknown>, key: string): unknown[] {
  const val = obj[key];
  return Array.isArray(val) ? val : [];
}

function SummaryGrid({
  items,
}: {
  items: Array<{ label: string; value: React.ReactNode }>;
}): React.ReactElement {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs"
        >
          <div className="text-[11px] text-muted-foreground">{item.label}</div>
          <div className="mt-0.5 font-medium text-foreground">{item.value}</div>
        </div>
      ))}
    </div>
  );
}

type PayloadRenderer = (payload: Record<string, unknown>) => React.ReactElement;

/**
 * Open/Closed Proposal Renderer Registry:
 * Maps each DraftKind or RecommendationCategory to a clean structured preview.
 * Future Phase 3 AI Agent tool-call kinds plug in here without changing views.
 */
export const PROPOSAL_RENDERER_REGISTRY: Partial<
  Record<DraftKind | RecommendationCategory, PayloadRenderer>
> = {
  CAMPAIGN: (payload) => {
    const currency = getStr(payload, 'currency') ?? 'USD';
    const daily = getStr(payload, 'dailyBudgetMicros');
    const lifetime = getStr(payload, 'lifetimeBudgetMicros');
    const adGroups = getArray(payload, 'adGroups');
    const adSets = getArray(payload, 'adSets');
    const bidding = payload['bidding'];
    const strategy =
      typeof bidding === 'object' && bidding !== null && !Array.isArray(bidding)
        ? getStr(bidding as Record<string, unknown>, 'strategy')
        : null;

    return (
      <SummaryGrid
        items={[
          { label: 'Campaign Name', value: getStr(payload, 'name') ?? 'Untitled Campaign' },
          {
            label: 'Budget',
            value: daily
              ? `${fmtMoney(daily, currency)} / day`
              : lifetime
                ? `${fmtMoney(lifetime, currency)} lifetime`
                : 'Not specified',
          },
          {
            label: 'Objective / Strategy',
            value: getStr(payload, 'objective') ?? strategy ?? 'Default',
          },
          {
            label: 'Child Groups / Sets',
            value: `${adGroups.length || adSets.length} configured`,
          },
        ]}
      />
    );
  },

  AD_GROUP: (payload) => {
    const currency = getStr(payload, 'currency') ?? 'USD';
    const daily = getStr(payload, 'dailyBudgetMicros');
    const bid = getStr(payload, 'bidAmountMicros');
    const keywords = getArray(payload, 'keywords');
    const placements = getArray(payload, 'placements');

    return (
      <SummaryGrid
        items={[
          { label: 'Ad Group / Set Name', value: getStr(payload, 'name') ?? 'Untitled' },
          {
            label: 'Budget / Bid',
            value: daily
              ? `${fmtMoney(daily, currency)} / day`
              : bid
                ? `${fmtMoney(bid, currency)} max bid`
                : 'Inherited from campaign',
          },
          {
            label: 'Keywords / Placements',
            value:
              keywords.length > 0
                ? `${keywords.length} keywords`
                : placements.length > 0
                  ? `${placements.length} placements`
                  : 'Default targeting',
          },
          {
            label: 'Parent Campaign ID',
            value: (
              <span className="font-mono text-[11px]">
                {getStr(payload, 'campaignId') ?? '—'}
              </span>
            ),
          },
        ]}
      />
    );
  },

  AD: (payload) => (
    <SummaryGrid
      items={[
        { label: 'Ad Name', value: getStr(payload, 'name') ?? 'Untitled Ad' },
        {
          label: 'Creative ID',
          value: (
            <span className="font-mono text-[11px]">
              {getStr(payload, 'creativeId') ?? 'Inline creative'}
            </span>
          ),
        },
        {
          label: 'Parent Group ID',
          value: (
            <span className="font-mono text-[11px]">
              {getStr(payload, 'adGroupId') ?? '—'}
            </span>
          ),
        },
      ]}
    />
  ),

  BUDGET_CHANGE: (payload) => {
    const currency = getStr(payload, 'currency') ?? 'USD';
    const daily = getStr(payload, 'dailyBudgetMicros');
    return (
      <SummaryGrid
        items={[
          { label: 'Proposal Name', value: getStr(payload, 'name') ?? 'Budget Adjustment' },
          {
            label: 'Proposed Daily Budget',
            value: daily ? fmtMoney(daily, currency) : '—',
          },
          {
            label: 'Target Campaign ID',
            value: (
              <span className="font-mono text-[11px]">
                {getStr(payload, 'campaignId') ?? '—'}
              </span>
            ),
          },
          { label: 'Rationale', value: getStr(payload, 'reason') ?? '—' },
        ]}
      />
    );
  },

  STATUS_CHANGE: (payload) => {
    const action = getStr(payload, 'action');
    const keywords = getArray(payload, 'keywords');

    if (action === 'ADD_NEGATIVE_KEYWORDS') {
      return (
        <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
          <div className="font-medium text-foreground">
            Proposed Negative Keywords ({keywords.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {keywords.map((kw, idx) => {
              const obj =
                typeof kw === 'object' && kw !== null ? (kw as Record<string, unknown>) : {};
              return (
                <Badge key={idx} variant="outline" className="font-mono text-[11px]">
                  [{getStr(obj, 'matchType') ?? 'PHRASE'}] {getStr(obj, 'text') ?? ''}
                </Badge>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <SummaryGrid
        items={[
          { label: 'Requested Status', value: getStr(payload, 'status') ?? 'PAUSED' },
          {
            label: 'Target Entity',
            value: (
              <span className="font-mono text-[11px]">
                {getStr(payload, 'adId') ?? getStr(payload, 'campaignId') ?? '—'}
              </span>
            ),
          },
          { label: 'Reason', value: getStr(payload, 'reason') ?? '—' },
        ]}
      />
    );
  },
};

export function ProposalPayloadSummary({
  kind,
  payload,
}: {
  kind: DraftKind | RecommendationCategory;
  payload: Record<string, unknown>;
}): React.ReactElement {
  const renderer = PROPOSAL_RENDERER_REGISTRY[kind];
  if (renderer) {
    return renderer(payload);
  }
  return (
    <pre className="max-h-48 overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-[11px] text-muted-foreground">
      {JSON.stringify(payload, null, 2)}
    </pre>
  );
}
