import { Plus, Search, Sparkles, X } from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { SectionCard } from '@/shared/patterns';
import {
  Badge,
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtInt, fmtMoney } from '@/shared/utils/format';
import { MoneyInput } from '@/shared/writes';
import {
  createDefaultGoogleAdGroup,
  createDefaultMetaAdSet,
  nextLocalDraftKey,
  type BuilderState,
  type GoogleAdGroupDraft,
  type KeywordInputRow,
  type MetaAdSetDraft,
} from '../../model';
import {
  useBuilderAudiences,
  useBuilderTrackers,
  useKeywordIdeasMutation,
  useTargetingSearch,
} from '../../queries';
import { GroupTabsBar } from '../GroupTabsBar';

const META_PLACEMENT_OPTIONS = [
  'facebook_feed',
  'facebook_stories',
  'facebook_reels',
  'facebook_marketplace',
  'instagram_feed',
  'instagram_stories',
  'instagram_reels',
  'instagram_explore',
  'audience_network',
] as const;

const META_OPTIMIZATION_GOALS = [
  'OFFSITE_CONVERSIONS',
  'LINK_CLICKS',
  'LANDING_PAGE_VIEWS',
  'IMPRESSIONS',
  'REACH',
  'LEAD_GENERATION',
  'VALUE',
] as const;

const META_BILLING_EVENTS = ['IMPRESSIONS', 'LINK_CLICKS', 'THRUPLAY'] as const;
const META_GENDER_OPTIONS = ['ALL', 'MALE', 'FEMALE'] as const;

export function StepTargetingDiscovery({
  state,
  onChange,
}: {
  state: BuilderState;
  onChange: (next: BuilderState) => void;
}): React.ReactElement {
  const [seedInput, setSeedInput] = useState('laptop, monitor');
  const [newKwText, setNewKwText] = useState('');
  const [newKwMatch, setNewKwMatch] = useState<KeywordInputRow['matchType']>('PHRASE');
  const [newNegText, setNewNegText] = useState('');
  const [newSearchTheme, setNewSearchTheme] = useState('');
  const [targetingQuery, setTargetingQuery] = useState('');
  const [targetingType, setTargetingType] = useState<'INTEREST' | 'BEHAVIOR' | 'GEO'>('INTEREST');

  const keywordIdeas = useKeywordIdeasMutation();
  const targetingSearch = useTargetingSearch(state.accountId, targetingQuery, targetingType);
  const audiencesQuery = useBuilderAudiences(state.accountId);
  const trackersQuery = useBuilderTrackers(state.accountId);

  if (state.kind === 'AD') {
    return (
      <SectionCard
        title="Step 3 · Targeting & Keywords"
        description="Targeting is inherited from your selected Ad Group / Ad Set"
      >
        <p className="text-xs text-muted-foreground">
          Proceed to the next step to attach a creative to this standalone ad.
        </p>
      </SectionCard>
    );
  }

  const handleFetchIdeas = async () => {
    const seeds = seedInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (seeds.length === 0) return;
    try {
      await keywordIdeas.mutateAsync({
        accountId: state.accountId,
        seedKeywords: seeds,
        languageId: '1000',
        geoTargetIds: ['2050'],
      });
    } catch (err) {
      toast.error(isApiError(err) ? err.message : 'Failed to fetch keyword ideas.');
    }
  };

  if (state.platform === 'GOOGLE') {
    const activeIdx = Math.min(state.activeGroupIndex, Math.max(0, state.googleAdGroups.length - 1));
    const activeGroup = state.googleAdGroups[activeIdx] ?? createDefaultGoogleAdGroup(1);
    const isPMax = state.googleChannelType === 'PERFORMANCE_MAX' && state.kind === 'CAMPAIGN';
    const isSearch = state.googleChannelType === 'SEARCH' || state.kind === 'AD_GROUP';
    const groupNoun = isPMax ? 'Asset Group' : 'Ad Group';

    const updateActiveGroup = (patch: Partial<GoogleAdGroupDraft>) => {
      onChange({
        ...state,
        googleAdGroups: state.googleAdGroups.map((g, idx) =>
          idx === activeIdx ? { ...g, ...patch } : g,
        ),
      });
    };

    const addKeyword = (kw: KeywordInputRow) => {
      if (!kw.text.trim()) return;
      const exists = activeGroup.keywords.some(
        (item) =>
          item.text.toLowerCase() === kw.text.trim().toLowerCase() &&
          item.matchType === kw.matchType,
      );
      if (exists) return;
      updateActiveGroup({
        keywords: [...activeGroup.keywords, { text: kw.text.trim(), matchType: kw.matchType }],
      });
    };

    return (
      <div className="space-y-6">
        <SectionCard
          title={`Step 3 · ${groupNoun}s, Geo Targets & Keywords`}
          description="Manage one or more Ad Groups / Asset Groups, campaign geo/languages, and search keywords"
        >
          {state.kind === 'CAMPAIGN' && (
            <div className="mb-5 grid grid-cols-1 gap-4 rounded-md border border-border bg-muted/15 p-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="geo-targets">Campaign Geo Targets (ISO codes)</Label>
                <Input
                  id="geo-targets"
                  value={state.geoTargets.join(', ')}
                  onChange={(e) =>
                    onChange({
                      ...state,
                      geoTargets: e.target.value
                        .split(',')
                        .map((s) => s.trim().toUpperCase())
                        .filter(Boolean),
                    })
                  }
                  placeholder="BD, US"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="google-langs">Campaign Languages (ISO codes)</Label>
                <Input
                  id="google-langs"
                  value={state.languages.join(', ')}
                  onChange={(e) =>
                    onChange({
                      ...state,
                      languages: e.target.value
                        .split(',')
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean),
                    })
                  }
                  placeholder="en, bn"
                />
              </div>
            </div>
          )}

          {state.kind === 'CAMPAIGN' && (
            <div className="mb-4">
              <GroupTabsBar
                entityLabel={groupNoun}
                items={state.googleAdGroups.map((g) => ({
                  id: g.id,
                  label: g.name,
                  badge: `${g.ads.length} ad${g.ads.length === 1 ? '' : 's'}`,
                }))}
                activeIndex={activeIdx}
                onSelect={(idx) => onChange({ ...state, activeGroupIndex: idx, activeAdIndex: 0 })}
                onAdd={() =>
                  onChange({
                    ...state,
                    googleAdGroups: [
                      ...state.googleAdGroups,
                      createDefaultGoogleAdGroup(state.googleAdGroups.length + 1),
                    ],
                    activeGroupIndex: state.googleAdGroups.length,
                    activeAdIndex: 0,
                  })
                }
                onDuplicate={(idx) => {
                  const src = state.googleAdGroups[idx];
                  if (!src) return;
                  const clone: GoogleAdGroupDraft = {
                    ...src,
                    id: nextLocalDraftKey('gag'),
                    name: `${src.name} (Copy)`,
                    ads: src.ads.map((a) => ({ ...a, id: nextLocalDraftKey('gad') })),
                  };
                  onChange({
                    ...state,
                    googleAdGroups: [...state.googleAdGroups, clone],
                    activeGroupIndex: state.googleAdGroups.length,
                    activeAdIndex: 0,
                  });
                }}
                onRemove={(idx) => {
                  const next = state.googleAdGroups.filter((_, i) => i !== idx);
                  onChange({
                    ...state,
                    googleAdGroups: next,
                    activeGroupIndex: Math.max(0, Math.min(idx, next.length - 1)),
                    activeAdIndex: 0,
                  });
                }}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ag-name">{groupNoun} Name</Label>
              <Input
                id="ag-name"
                value={activeGroup.name}
                onChange={(e) => updateActiveGroup({ name: e.target.value })}
              />
            </div>

            {!isPMax && (
              <div className="space-y-1.5">
                <Label htmlFor="ag-bid">Max CPC Bid ({state.currency})</Label>
                <MoneyInput
                  id="ag-bid"
                  currency={state.currency}
                  value={activeGroup.bidAmount}
                  onChange={(val) => updateActiveGroup({ bidAmount: val })}
                />
              </div>
            )}
          </div>

          {isPMax && (
            <div className="mt-5 space-y-3 border-t border-border pt-4">
              <Label>Performance Max Search Themes ({activeGroup.searchThemes.length})</Label>
              <div className="flex max-w-md gap-2">
                <Input
                  value={newSearchTheme}
                  onChange={(e) => setNewSearchTheme(e.target.value)}
                  placeholder="e.g. gaming laptops dhaka"
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() => {
                    const trimmed = newSearchTheme.trim();
                    if (!trimmed || activeGroup.searchThemes.includes(trimmed)) return;
                    updateActiveGroup({ searchThemes: [...activeGroup.searchThemes, trimmed] });
                    setNewSearchTheme('');
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Theme
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeGroup.searchThemes.map((theme) => (
                  <Badge key={theme} variant="secondary" className="gap-1.5 text-xs">
                    <span>{theme}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveGroup({
                          searchThemes: activeGroup.searchThemes.filter((t) => t !== theme),
                        })
                      }
                      aria-label={`Remove theme ${theme}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {isSearch && (
            <div className="mt-5 grid grid-cols-1 gap-6 border-t border-border pt-4 md:grid-cols-2">
              <div className="space-y-3">
                <Label>Target Keywords ({activeGroup.keywords.length})</Label>
                <div className="flex gap-2">
                  <Input
                    value={newKwText}
                    onChange={(e) => setNewKwText(e.target.value)}
                    placeholder="Add keyword…"
                    className="h-8 text-xs"
                  />
                  <Select
                    value={newKwMatch}
                    onValueChange={(v) => setNewKwMatch(v as KeywordInputRow['matchType'])}
                  >
                    <SelectTrigger className="h-8 w-[110px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EXACT">EXACT</SelectItem>
                      <SelectItem value="PHRASE">PHRASE</SelectItem>
                      <SelectItem value="BROAD">BROAD</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      addKeyword({ text: newKwText, matchType: newKwMatch });
                      setNewKwText('');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeGroup.keywords.map((kw, idx) => (
                    <Badge key={`${kw.text}-${idx}`} variant="secondary" className="gap-1.5 text-xs">
                      <span className="font-mono text-[10px]">{kw.matchType}</span>
                      <span>{kw.text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveGroup({
                            keywords: activeGroup.keywords.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label={`Remove ${kw.text}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <Label>Negative Exclusions ({activeGroup.negativeKeywords.length})</Label>
                <div className="flex gap-2">
                  <Input
                    value={newNegText}
                    onChange={(e) => setNewNegText(e.target.value)}
                    placeholder="Add negative keyword…"
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      if (!newNegText.trim()) return;
                      updateActiveGroup({
                        negativeKeywords: [
                          ...activeGroup.negativeKeywords,
                          { text: newNegText.trim(), matchType: 'PHRASE' },
                        ],
                      });
                      setNewNegText('');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeGroup.negativeKeywords.map((kw, idx) => (
                    <Badge key={`${kw.text}-${idx}`} variant="danger" className="gap-1.5 text-xs">
                      <span>- {kw.text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveGroup({
                            negativeKeywords: activeGroup.negativeKeywords.filter(
                              (_, i) => i !== idx,
                            ),
                          })
                        }
                        aria-label={`Remove negative ${kw.text}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          )}
        </SectionCard>

        {isSearch && (
          <SectionCard
            title="Google Keyword Planner Ideas"
            description="Discover monthly search volume and top-of-page CPC ranges for the active Ad Group"
            actions={
              <div className="flex items-center gap-2">
                <Input
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                  placeholder="Seed terms (comma-separated)"
                  className="h-8 w-56 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={keywordIdeas.isPending}
                  onClick={() => void handleFetchIdeas()}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {keywordIdeas.isPending ? 'Loading…' : 'Get Ideas'}
                </Button>
              </div>
            }
          >
            {keywordIdeas.data ? (
              <div className="divide-y divide-border rounded-md border border-border text-xs">
                {keywordIdeas.data.data.slice(0, 8).map((idea) => (
                  <div
                    key={idea.text}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                  >
                    <div>
                      <span className="font-medium text-foreground">{idea.text}</span>
                      <span className="ml-2 text-muted-foreground">
                        {fmtInt(idea.avgMonthlySearches)} / mo · {idea.competition}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="tabular-nums text-muted-foreground">
                        {fmtMoney(idea.lowTopOfPageBidMicros, idea.currency)} –{' '}
                        {fmtMoney(idea.highTopOfPageBidMicros, idea.currency)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => addKeyword({ text: idea.text, matchType: 'PHRASE' })}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Enter seed keywords and click <strong>Get Ideas</strong> to query Google Keyword
                Planner forecasts.
              </p>
            )}
          </SectionCard>
        )}
      </div>
    );
  }

  // Meta Ad Sets (supports multiple Ad Sets cleanly)
  const activeIdx = Math.min(state.activeGroupIndex, Math.max(0, state.metaAdSets.length - 1));
  const activeSet = state.metaAdSets[activeIdx] ?? createDefaultMetaAdSet(1);
  const metaAudiences = (audiencesQuery.data?.data ?? []).filter((a) => a.platform === 'META');
  const metaPixels = (trackersQuery.data?.data ?? []).filter(
    (t) => t.platform === 'META' && t.kind === 'PIXEL',
  );

  const updateActiveSet = (patch: Partial<MetaAdSetDraft>) => {
    onChange({
      ...state,
      metaAdSets: state.metaAdSets.map((s, idx) => (idx === activeIdx ? { ...s, ...patch } : s)),
    });
  };

  const togglePlacement = (placement: string) => {
    const exists = activeSet.placements.includes(placement);
    updateActiveSet({
      placements: exists
        ? activeSet.placements.filter((p) => p !== placement)
        : [...activeSet.placements, placement],
    });
  };

  const toggleCustomAudience = (externalId: string) => {
    const exists = activeSet.customAudienceIds.includes(externalId);
    updateActiveSet({
      customAudienceIds: exists
        ? activeSet.customAudienceIds.filter((id) => id !== externalId)
        : [...activeSet.customAudienceIds, externalId],
    });
  };

  const handlePickTargetingOption = (opt: { id: string; name: string }) => {
    if (targetingType === 'INTEREST') {
      if (activeSet.interests.some((i) => i.id === opt.id)) return;
      updateActiveSet({
        interests: [...activeSet.interests, { id: opt.id, name: opt.name }],
      });
      return;
    }
    if (targetingType === 'BEHAVIOR') {
      if (activeSet.behaviors.some((b) => b.id === opt.id)) return;
      updateActiveSet({
        behaviors: [...activeSet.behaviors, { id: opt.id, name: opt.name }],
      });
      return;
    }
    const iso = opt.id.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(iso)) {
      if (!activeSet.geoTargets.includes(iso)) {
        updateActiveSet({ geoTargets: [...activeSet.geoTargets, iso] });
      }
      return;
    }
    toast.info(`Selected geo "${opt.name}" (${opt.id}). Enter 2-letter country ISO codes above.`);
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title="Step 3 · Ad Sets, Audience & Placements"
        description="Build multiple Ad Sets to split-test audiences, placements, or pixels inside this campaign"
      >
        {state.kind === 'CAMPAIGN' && (
          <div className="mb-4">
            <GroupTabsBar
              entityLabel="Ad Set"
              items={state.metaAdSets.map((s) => ({
                id: s.id,
                label: s.name,
                badge: `${s.ads.length} ad${s.ads.length === 1 ? '' : 's'}`,
              }))}
              activeIndex={activeIdx}
              onSelect={(idx) => onChange({ ...state, activeGroupIndex: idx, activeAdIndex: 0 })}
              onAdd={() => {
                const nextSet = createDefaultMetaAdSet(state.metaAdSets.length + 1);
                nextSet.pixelId = activeSet.pixelId;
                nextSet.conversionEvent = activeSet.conversionEvent;
                onChange({
                  ...state,
                  metaAdSets: [...state.metaAdSets, nextSet],
                  activeGroupIndex: state.metaAdSets.length,
                  activeAdIndex: 0,
                });
              }}
              onDuplicate={(idx) => {
                const src = state.metaAdSets[idx];
                if (!src) return;
                const clone: MetaAdSetDraft = {
                  ...src,
                  id: nextLocalDraftKey('mas'),
                  name: `${src.name} (Copy)`,
                  ads: src.ads.map((a) => ({ ...a, id: nextLocalDraftKey('mad') })),
                };
                onChange({
                  ...state,
                  metaAdSets: [...state.metaAdSets, clone],
                  activeGroupIndex: state.metaAdSets.length,
                  activeAdIndex: 0,
                });
              }}
              onRemove={(idx) => {
                const next = state.metaAdSets.filter((_, i) => i !== idx);
                onChange({
                  ...state,
                  metaAdSets: next,
                  activeGroupIndex: Math.max(0, Math.min(idx, next.length - 1)),
                  activeAdIndex: 0,
                });
              }}
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="adset-name">Ad Set Name</Label>
            <Input
              id="adset-name"
              value={activeSet.name}
              onChange={(e) => updateActiveSet({ name: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Optimization Goal</Label>
            <Select
              value={activeSet.optimizationGoal}
              onValueChange={(v) => updateActiveSet({ optimizationGoal: v })}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {META_OPTIMIZATION_GOALS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Billing Event</Label>
            <Select
              value={activeSet.billingEvent}
              onValueChange={(v) => updateActiveSet({ billingEvent: v })}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {META_BILLING_EVENTS.map((ev) => (
                  <SelectItem key={ev} value={ev}>
                    {ev}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {metaPixels.length > 0 && state.metaAdSets.length > 1 && (
          <div className="mt-3 max-w-sm space-y-1">
            <Label className="text-[11px] text-muted-foreground">Ad Set Pixel Override</Label>
            <Select
              value={activeSet.pixelId || 'NONE'}
              onValueChange={(v) => updateActiveSet({ pixelId: v === 'NONE' ? '' : v })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">No Pixel</SelectItem>
                {metaPixels.map((px) => (
                  <SelectItem key={px.id} value={px.externalId}>
                    {px.name} ({px.externalId})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {(state.metaCatalogId.trim() || activeSet.productSetId) && (
          <div className="mt-3 max-w-sm space-y-1">
            <Label htmlFor="adset-product-set">Ad Set Product Set ID</Label>
            <Input
              id="adset-product-set"
              value={activeSet.productSetId}
              onChange={(e) => updateActiveSet({ productSetId: e.target.value })}
            />
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="meta-geo">Geo Countries (ISO codes)</Label>
            <Input
              id="meta-geo"
              value={activeSet.geoTargets.join(', ')}
              onChange={(e) =>
                updateActiveSet({
                  geoTargets: e.target.value
                    .split(',')
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean),
                })
              }
              placeholder="BD, US"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Gender</Label>
            <Select
              value={activeSet.genders[0] ?? 'ALL'}
              onValueChange={(v) => updateActiveSet({ genders: [v] })}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {META_GENDER_OPTIONS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="age-min">Age Min</Label>
            <Input
              id="age-min"
              type="number"
              min={13}
              max={65}
              value={activeSet.ageMin}
              onChange={(e) => updateActiveSet({ ageMin: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="age-max">Age Max</Label>
            <Input
              id="age-max"
              type="number"
              min={18}
              max={65}
              value={activeSet.ageMax}
              onChange={(e) => updateActiveSet({ ageMax: Number(e.target.value) })}
            />
          </div>
        </div>

        {state.specialAdCategories.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            AdPilot declares the ad sets’ audience countries on the campaign. Use ages 18–65+ for
            housing, employment, and financial Special Ad Categories.
          </p>
        )}

        {metaAudiences.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-border pt-4">
            <Label>Custom &amp; Lookalike Audiences ({activeSet.customAudienceIds.length} selected)</Label>
            <div className="flex flex-wrap gap-2">
              {metaAudiences.map((aud) => {
                const selected = activeSet.customAudienceIds.includes(aud.externalId);
                return (
                  <button
                    key={aud.id}
                    type="button"
                    onClick={() => toggleCustomAudience(aud.externalId)}
                    className={
                      selected
                        ? 'rounded-md border border-primary bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary'
                        : 'rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground'
                    }
                  >
                    {aud.name} ({aud.kind})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-4 space-y-2 border-t border-border pt-4">
          <Label>Placements</Label>
          <div className="flex flex-wrap gap-2">
            {META_PLACEMENT_OPTIONS.map((p) => {
              const checked = activeSet.placements.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePlacement(p)}
                  className={
                    checked
                      ? 'rounded-md border border-primary bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary'
                      : 'rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground'
                  }
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 space-y-3 border-t border-border pt-4">
          <Label>Meta Detailed Targeting Discovery (Interests, Behaviors, Geo)</Label>
          <div className="flex flex-wrap gap-2">
            <Select
              value={targetingType}
              onValueChange={(v) => setTargetingType(v as 'INTEREST' | 'BEHAVIOR' | 'GEO')}
            >
              <SelectTrigger className="h-9 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="INTEREST">INTEREST</SelectItem>
                <SelectItem value="BEHAVIOR">BEHAVIOR</SelectItem>
                <SelectItem value="GEO">GEO</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative min-w-[240px] max-w-md flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={targetingQuery}
                onChange={(e) => setTargetingQuery(e.target.value)}
                placeholder={`Search Meta ${targetingType.toLowerCase()}s (min 2 chars)…`}
                className="pl-8 text-xs"
              />
            </div>
          </div>

          {targetingSearch.data && targetingSearch.data.data.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {targetingSearch.data.data.slice(0, 10).map((opt) => (
                <Button
                  key={`${opt.type}-${opt.id}`}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => handlePickTargetingOption(opt)}
                >
                  <Plus className="h-3 w-3" />
                  <span>{opt.name}</span>
                  <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                    #{opt.id}
                  </span>
                </Button>
              ))}
            </div>
          )}

          {activeSet.interests.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">Selected Interests</div>
              <div className="flex flex-wrap gap-1.5">
                {activeSet.interests.map((interest) => (
                  <Badge key={interest.id} variant="secondary" className="gap-1.5 text-xs">
                    <span>{interest.name}</span>
                    <span className="font-mono text-[10px] opacity-70">#{interest.id}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveSet({
                          interests: activeSet.interests.filter((i) => i.id !== interest.id),
                        })
                      }
                      aria-label={`Remove ${interest.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {activeSet.behaviors.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">Selected Behaviors</div>
              <div className="flex flex-wrap gap-1.5">
                {activeSet.behaviors.map((behavior) => (
                  <Badge key={behavior.id} variant="outline" className="gap-1.5 text-xs">
                    <span>{behavior.name}</span>
                    <span className="font-mono text-[10px] opacity-70">#{behavior.id}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveSet({
                          behaviors: activeSet.behaviors.filter((b) => b.id !== behavior.id),
                        })
                      }
                      aria-label={`Remove ${behavior.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
