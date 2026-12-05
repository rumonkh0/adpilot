import type { AdAccountItem, DraftKind } from '@adpilot/shared';
import React from 'react';
import { PlatformBadge, SectionCard } from '@/shared/patterns';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import {
  createInitialBuilderState,
  type BuilderState,
  type GoogleChannelType,
} from '../../model';
import {
  useBuilderCatalogs,
  useBuilderTrackers,
  useParentEntities,
  usePromotablePages,
} from '../../queries';

const META_OBJECTIVES = [
  'OUTCOME_SALES',
  'OUTCOME_LEADS',
  'OUTCOME_TRAFFIC',
  'OUTCOME_ENGAGEMENT',
  'OUTCOME_AWARENESS',
  'OUTCOME_APP_PROMOTION',
] as const;

const META_SPECIAL_CATEGORIES = [
  'CREDIT',
  'EMPLOYMENT',
  'HOUSING',
  'ISSUES_ELECTIONS_POLITICS',
] as const;

const META_CONVERSION_EVENTS = [
  'PURCHASE',
  'LEAD',
  'ADD_TO_CART',
  'INITIATE_CHECKOUT',
  'COMPLETE_REGISTRATION',
  'VIEW_CONTENT',
] as const;

const GOOGLE_CHANNELS: Array<{ value: GoogleChannelType; label: string }> = [
  { value: 'SEARCH', label: 'Search (Responsive Search Ads & Keywords)' },
  { value: 'PERFORMANCE_MAX', label: 'Performance Max (Asset Groups & Search Themes)' },
  { value: 'SHOPPING', label: 'Shopping (Merchant Center Product Feed)' },
  { value: 'DISPLAY', label: 'Display (Responsive Display Ads)' },
  { value: 'VIDEO', label: 'Video (YouTube Responsive Video Ads)' },
];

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
  const isMeta = state.platform === 'META';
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
  const pagesQuery = usePromotablePages(state.accountId, isMeta);
  const trackersQuery = useBuilderTrackers(state.accountId);
  const catalogsQuery = useBuilderCatalogs(state.accountId, isMeta && state.kind === 'CAMPAIGN');

  const metaPages = pagesQuery.data?.data ?? [];
  const metaPixels = (trackersQuery.data?.data ?? []).filter(
    (t) => t.platform === 'META' && t.kind === 'PIXEL',
  );
  const metaCatalogs = catalogsQuery.data?.data ?? [];

  const activeMetaSet = state.metaAdSets[0];
  const currentPixelId = activeMetaSet?.pixelId ?? '';
  const currentConvEvent = activeMetaSet?.conversionEvent ?? 'PURCHASE';

  const entityNameValue =
    state.kind === 'AD_GROUP'
      ? (state.platform === 'GOOGLE'
          ? state.googleAdGroups[0]?.name
          : state.metaAdSets[0]?.name) ?? state.name
      : state.kind === 'AD'
        ? (state.platform === 'GOOGLE'
            ? state.googleAdGroups[0]?.ads[0]?.name
            : state.metaAdSets[0]?.ads[0]?.name) ?? state.name
        : state.name;

  const handleEntityNameChange = (val: string) => {
    if (state.kind === 'AD_GROUP') {
      if (state.platform === 'GOOGLE') {
        onChange({
          ...state,
          name: val,
          googleAdGroups: state.googleAdGroups.map((g, i) => (i === 0 ? { ...g, name: val } : g)),
        });
      } else {
        onChange({
          ...state,
          name: val,
          metaAdSets: state.metaAdSets.map((s, i) => (i === 0 ? { ...s, name: val } : s)),
        });
      }
      return;
    }
    if (state.kind === 'AD') {
      if (state.platform === 'GOOGLE') {
        onChange({
          ...state,
          name: val,
          googleAdGroups: state.googleAdGroups.map((g, gi) =>
            gi === 0
              ? { ...g, ads: g.ads.map((a, ai) => (ai === 0 ? { ...a, name: val } : a)) }
              : g,
          ),
        });
      } else {
        onChange({
          ...state,
          name: val,
          metaAdSets: state.metaAdSets.map((s, si) =>
            si === 0
              ? { ...s, ads: s.ads.map((a, ai) => (ai === 0 ? { ...a, name: val } : a)) }
              : s,
          ),
        });
      }
      return;
    }
    onChange({ ...state, name: val });
  };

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
      metaPageId: '',
      metaCatalogId: '',
      metaAdSets: state.metaAdSets.map((s) => ({ ...s, pixelId: '' })),
    });
  };

  const applyMetaTrackingToAllSets = (patch: { pixelId?: string; conversionEvent?: string }) => {
    onChange({
      ...state,
      metaAdSets: state.metaAdSets.map((s) => ({
        ...s,
        ...(patch.pixelId !== undefined ? { pixelId: patch.pixelId } : {}),
        ...(patch.conversionEvent !== undefined
          ? { conversionEvent: patch.conversionEvent }
          : {}),
      })),
    });
  };

  const toggleSpecialCategory = (cat: string) => {
    const exists = state.specialAdCategories.includes(cat);
    onChange({
      ...state,
      specialAdCategories: exists
        ? state.specialAdCategories.filter((c) => c !== cat)
        : [...state.specialAdCategories, cat],
    });
  };

  return (
    <SectionCard
      title="Step 1 · Channel, Account & Native Identity"
      description="Choose the ad account, campaign type, Facebook Page / Pixel (Meta), or channel (Google)"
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
            value={entityNameValue}
            onChange={(e) => handleEntityNameChange(e.target.value)}
            placeholder={
              state.platform === 'GOOGLE'
                ? 'Brand Search — Winter Electronics'
                : 'Prospecting Conversions — Reels'
            }
          />
        </div>

        {state.platform === 'GOOGLE' && state.kind === 'CAMPAIGN' && (
          <>
            <div className="space-y-1.5">
              <Label>Google Advertising Channel</Label>
              <Select
                value={state.googleChannelType}
                onValueChange={(val) =>
                  onChange({
                    ...state,
                    googleChannelType: val as GoogleChannelType,
                    activeGroupIndex: 0,
                    activeAdIndex: 0,
                  })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GOOGLE_CHANNELS.map((ch) => (
                    <SelectItem key={ch.value} value={ch.value}>
                      {ch.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {state.googleChannelType === 'SHOPPING' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="google-merchant-id">Merchant Center ID (Required)</Label>
                  <Input
                    id="google-merchant-id"
                    value={state.googleMerchantId}
                    onChange={(e) => onChange({ ...state, googleMerchantId: e.target.value })}
                    placeholder="123456789"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="google-sales-country">Feed Sales Country (ISO)</Label>
                  <Input
                    id="google-sales-country"
                    value={state.googleSalesCountry}
                    onChange={(e) =>
                      onChange({ ...state, googleSalesCountry: e.target.value.toUpperCase() })
                    }
                    placeholder="BD"
                  />
                </div>
              </>
            )}
          </>
        )}

        {isMeta && state.kind === 'CAMPAIGN' && (
          <>
            <div className="space-y-1.5">
              <Label>Meta Campaign Objective</Label>
              <Select
                value={state.metaAdvantagePlusShopping ? 'OUTCOME_SALES' : state.objective}
                disabled={state.metaAdvantagePlusShopping}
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

            <div className="space-y-1.5">
              <Label>Budget Level (CBO vs ABO)</Label>
              <Select
                value={state.metaAdvantagePlusShopping ? 'CBO' : state.metaAdSetBudgetMode}
                disabled={state.metaAdvantagePlusShopping}
                onValueChange={(val) =>
                  onChange({ ...state, metaAdSetBudgetMode: val as 'CBO' | 'ABO' })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CBO">Advantage+ Campaign Budget (CBO)</SelectItem>
                  <SelectItem value="ABO">Ad Set Budget Optimization (ABO)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}

        {isMeta && (state.kind === 'CAMPAIGN' || state.kind === 'AD') && (
          <div className="space-y-1.5">
            <Label htmlFor="meta-page-id">Facebook Page Identity (pageId)</Label>
            {metaPages.length > 0 && (
              <Select
                value={metaPages.some((p) => p.id === state.metaPageId) ? state.metaPageId : 'CUSTOM'}
                onValueChange={(val) =>
                  onChange({ ...state, metaPageId: val === 'CUSTOM' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose a connected Facebook Page" />
                </SelectTrigger>
                <SelectContent>
                  {metaPages.map((pg) => (
                    <SelectItem key={pg.id} value={pg.id}>
                      {pg.name} (ID: {pg.id}
                      {pg.instagramActorId ? ' + IG' : ''})
                    </SelectItem>
                  ))}
                  <SelectItem value="CUSTOM">Enter Page ID manually…</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Input
              id="meta-page-id"
              value={state.metaPageId}
              onChange={(e) => onChange({ ...state, metaPageId: e.target.value })}
              placeholder="Facebook Page ID (e.g. 102938475610293)"
              className="h-8 font-mono text-xs"
            />
          </div>
        )}

        {isMeta && state.kind !== 'AD' && (
          <div className="space-y-1.5">
            <Label htmlFor="meta-pixel-id">Default Meta Pixel / Dataset &amp; Event</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                value={
                  metaPixels.some((p) => p.externalId === currentPixelId)
                    ? currentPixelId
                    : 'NONE'
                }
                onValueChange={(val) =>
                  applyMetaTrackingToAllSets({ pixelId: val === 'NONE' ? '' : val })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select Pixel" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">No / Manual Pixel</SelectItem>
                  {metaPixels.map((px) => (
                    <SelectItem key={px.id} value={px.externalId}>
                      {px.name} ({px.externalId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={currentConvEvent}
                onValueChange={(val) => applyMetaTrackingToAllSets({ conversionEvent: val })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {META_CONVERSION_EVENTS.map((ev) => (
                    <SelectItem key={ev} value={ev}>
                      {ev}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input
              id="meta-pixel-id"
              value={currentPixelId}
              onChange={(e) => applyMetaTrackingToAllSets({ pixelId: e.target.value })}
              placeholder="Optional Pixel ID override (required for OFFSITE_CONVERSIONS)"
              className="h-8 font-mono text-xs"
            />
          </div>
        )}
      </div>

      {isMeta && state.kind === 'CAMPAIGN' && (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-foreground">
                Advantage+ Shopping &amp; Catalog
              </div>
              <div className="text-[11px] text-muted-foreground">
                Enable Advantage+ Shopping Campaign or attach a Commerce Catalog
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={state.metaAdvantagePlusShopping ? 'default' : 'outline'}
              onClick={() =>
                onChange({
                  ...state,
                  metaAdvantagePlusShopping: !state.metaAdvantagePlusShopping,
                  objective: !state.metaAdvantagePlusShopping ? 'OUTCOME_SALES' : state.objective,
                  metaAdSetBudgetMode: !state.metaAdvantagePlusShopping
                    ? 'CBO'
                    : state.metaAdSetBudgetMode,
                })
              }
            >
              {state.metaAdvantagePlusShopping
                ? 'Advantage+ Shopping: ON'
                : 'Enable Advantage+ Shopping'}
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Product Catalog (Optional)</Label>
              {metaCatalogs.length > 0 && (
                <Select
                  value={
                    metaCatalogs.some((c) => c.externalId === state.metaCatalogId)
                      ? state.metaCatalogId
                      : 'NONE'
                  }
                  onValueChange={(val) =>
                    onChange({ ...state, metaCatalogId: val === 'NONE' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Choose synced catalog" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">None / Manual</SelectItem>
                    {metaCatalogs.map((cat) => (
                      <SelectItem key={cat.id} value={cat.externalId}>
                        {cat.name} ({cat.itemCount} items)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Input
                value={state.metaCatalogId}
                onChange={(e) => onChange({ ...state, metaCatalogId: e.target.value })}
                placeholder="Catalog external ID (if using Catalog / Advantage+)"
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Special Ad Categories (Meta Compliance)</Label>
              <div className="flex flex-wrap gap-1.5">
                {META_SPECIAL_CATEGORIES.map((cat) => {
                  const selected = state.specialAdCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleSpecialCategory(cat)}
                      className={
                        selected
                          ? 'rounded border border-primary bg-primary/15 px-2.5 py-1 text-[11px] font-medium text-primary'
                          : 'rounded border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground'
                      }
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
        <PlatformBadge platform={state.platform} />
        <span>
          New entities always publish in <strong>PAUSED</strong> status and must pass live platform
          validation + guardrails first.
        </span>
      </div>
    </SectionCard>
  );
}
