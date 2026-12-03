import type { AdAccountItem, DraftKind } from '@adpilot/shared';
import React from 'react';
import { PlatformBadge, SectionCard } from '@/shared/patterns';
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { createInitialBuilderState, type BuilderState } from '../../model';
import { useParentEntities } from '../../queries';

const META_OBJECTIVES = [
  'OUTCOME_SALES',
  'OUTCOME_LEADS',
  'OUTCOME_TRAFFIC',
  'OUTCOME_ENGAGEMENT',
  'OUTCOME_AWARENESS',
] as const;

export function StepFoundation({
  state,
  accounts,
  isEditing,
  onChange,
}: {
  state: BuilderState;
  accounts: AdAccountItem[];
  isEditing: boolean;
  onChange: (next: BuilderState) => void;
}): React.ReactElement {
  const campaignsQuery = useParentEntities(
    state.accountId,
    'campaign',
    undefined,
    state.kind === 'AD_GROUP' || state.kind === 'AD',
  );
  const adGroupsQuery = useParentEntities(
    state.accountId,
    'ad_group',
    state.parentCampaignId || undefined,
    state.kind === 'AD' && Boolean(state.parentCampaignId),
  );

  const handleAccountChange = (accountId: string) => {
    const account = accounts.find((a) => a.id === accountId);
    if (!account) return;
    if (account.platform !== state.platform) {
      onChange(
        createInitialBuilderState({
          accountId: account.id,
          platform: account.platform,
          currency: account.currency,
          kind: state.kind,
        }),
      );
      return;
    }
    onChange({
      ...state,
      accountId: account.id,
      currency: account.currency,
      parentCampaignId: '',
      parentAdGroupId: '',
    });
  };

  return (
    <SectionCard
      title="Step 1 · Channel, Account & Structure"
      description="Choose the ad account, draft kind, and core naming"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Ad Account</Label>
          <Select
            value={state.accountId}
            onValueChange={handleAccountChange}
            disabled={isEditing}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Select an ad account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((acc) => (
                <SelectItem key={acc.id} value={acc.id}>
                  {acc.name} ({acc.platform} · {acc.currency})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Draft Kind</Label>
          <Select
            value={state.kind}
            disabled={isEditing}
            onValueChange={(val) => onChange({ ...state, kind: val as DraftKind })}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="CAMPAIGN">Full Campaign Tree (PAUSED)</SelectItem>
              <SelectItem value="AD_GROUP">
                Standalone {state.platform === 'GOOGLE' ? 'Ad Group' : 'Ad Set'}
              </SelectItem>
              <SelectItem value="AD">Standalone Ad</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {(state.kind === 'AD_GROUP' || state.kind === 'AD') && (
          <div className="space-y-1.5">
            <Label>Parent Campaign</Label>
            <Select
              value={state.parentCampaignId}
              onValueChange={(val) =>
                onChange({ ...state, parentCampaignId: val, parentAdGroupId: '' })
              }
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Select existing campaign" />
              </SelectTrigger>
              <SelectContent>
                {(campaignsQuery.data?.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {state.kind === 'AD' && (
          <div className="space-y-1.5">
            <Label>Parent {state.platform === 'GOOGLE' ? 'Ad Group' : 'Ad Set'}</Label>
            <Select
              value={state.parentAdGroupId}
              onValueChange={(val) => onChange({ ...state, parentAdGroupId: val })}
              disabled={!state.parentCampaignId}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Select parent group" />
              </SelectTrigger>
              <SelectContent>
                {(adGroupsQuery.data?.data ?? []).map((ag) => (
                  <SelectItem key={ag.id} value={ag.id}>
                    {ag.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="builder-name">
            {state.kind === 'CAMPAIGN'
              ? 'Campaign Name'
              : state.kind === 'AD_GROUP'
                ? `${state.platform === 'GOOGLE' ? 'Ad Group' : 'Ad Set'} Name`
                : 'Ad Name'}
          </Label>
          <Input
            id="builder-name"
            value={
              state.kind === 'AD_GROUP'
                ? state.adGroupName
                : state.kind === 'AD'
                  ? state.adName
                  : state.name
            }
            onChange={(e) => {
              const val = e.target.value;
              if (state.kind === 'AD_GROUP') {
                onChange({ ...state, adGroupName: val, name: val });
              } else if (state.kind === 'AD') {
                onChange({ ...state, adName: val, name: val });
              } else {
                onChange({ ...state, name: val });
              }
            }}
            placeholder={
              state.platform === 'GOOGLE'
                ? 'Brand Search — Winter Electronics'
                : 'Prospecting Conversions — Reels'
            }
          />
        </div>

        {state.platform === 'META' && state.kind === 'CAMPAIGN' && (
          <div className="space-y-1.5">
            <Label>Meta Campaign Objective</Label>
            <Select
              value={state.objective}
              onValueChange={(val) => onChange({ ...state, objective: val })}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {META_OBJECTIVES.map((obj) => (
                  <SelectItem key={obj} value={obj}>
                    {obj}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
        <PlatformBadge platform={state.platform} />
        <span>
          New entities always publish in <strong>PAUSED</strong> status and must pass validation +
          guardrails first.
        </span>
      </div>
    </SectionCard>
  );
}
