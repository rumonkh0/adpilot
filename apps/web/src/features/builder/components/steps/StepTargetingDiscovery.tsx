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
import type { BuilderState, KeywordInputRow } from '../../model';
import { useBuilderAudiences, useKeywordIdeasMutation, useTargetingSearch } from '../../queries';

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

  const addKeyword = (kw: KeywordInputRow) => {
    if (!kw.text.trim()) return;
    const exists = state.keywords.some(
      (item) =>
        item.text.toLowerCase() === kw.text.trim().toLowerCase() &&
        item.matchType === kw.matchType,
    );
    if (exists) return;
    onChange({
      ...state,
      keywords: [...state.keywords, { text: kw.text.trim(), matchType: kw.matchType }],
    });
  };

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
    const isPMax = state.googleChannelType === 'PERFORMANCE_MAX' && state.kind === 'CAMPAIGN';
    const isSearch = state.googleChannelType === 'SEARCH' || state.kind === 'AD_GROUP';

    return (
      <div className="space-y-6">
        <SectionCard
          title={`Step 3 · ${isPMax ? 'Asset Group, Geo & Search Themes' : 'Ad Group, Geo & Search Keywords'}`}
          description="Configure geo/language campaign criteria, match types, or import live Keyword Planner ideas"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="ag-name">{isPMax ? 'Asset Group Name' : 'Ad Group Name'}</Label>
              <Input
                id="ag-name"
                value={state.adGroupName}
                onChange={(e) => onChange({ ...state, adGroupName: e.target.value })}
              />
            </div>

            {!isPMax && (
              <div className="space-y-1.5">
                <Label htmlFor="ag-bid">Max CPC Bid ({state.currency})</Label>
                <MoneyInput
                  id="ag-bid"
                  currency={state.currency}
                  value={state.adGroupBidAmount}
                  onChange={(val) => onChange({ ...state, adGroupBidAmount: val })}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="geo-targets">Geo Targets (ISO codes)</Label>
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
              <Label htmlFor="google-langs">Languages (ISO codes)</Label>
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

          {isPMax && (
            <div className="mt-5 space-y-3 border-t border-border pt-4">
              <Label>Performance Max Search Themes ({state.googleSearchThemes.length})</Label>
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
                    if (!trimmed || state.googleSearchThemes.includes(trimmed)) return;
                    onChange({
                      ...state,
                      googleSearchThemes: [...state.googleSearchThemes, trimmed],
                    });
                    setNewSearchTheme('');
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Theme
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.googleSearchThemes.map((theme) => (
                  <Badge key={theme} variant="secondary" className="gap-1.5 text-xs">
                    <span>{theme}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          googleSearchThemes: state.googleSearchThemes.filter((t) => t !== theme),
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
                <Label>Target Keywords ({state.keywords.length})</Label>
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
                  {state.keywords.map((kw, idx) => (
                    <Badge key={`${kw.text}-${idx}`} variant="secondary" className="gap-1.5 text-xs">
                      <span className="font-mono text-[10px]">{kw.matchType}</span>
                      <span>{kw.text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...state,
                            keywords: state.keywords.filter((_, i) => i !== idx),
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
                <Label>Negative Exclusions ({state.negativeKeywords.length})</Label>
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
                      onChange({
                        ...state,
                        negativeKeywords: [
                          ...state.negativeKeywords,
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
                  {state.negativeKeywords.map((kw, idx) => (
                    <Badge key={`${kw.text}-${idx}`} variant="danger" className="gap-1.5 text-xs">
                      <span>- {kw.text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...state,
                            negativeKeywords: state.negativeKeywords.filter((_, i) => i !== idx),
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
            description="Discover monthly search volume and top-of-page CPC ranges"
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

  // Meta Ad Set audience, optimization & placements
  const metaAudiences = (audiencesQuery.data?.data ?? []).filter((a) => a.platform === 'META');

  const togglePlacement = (placement: string) => {
    const exists = state.metaPlacements.includes(placement);
    onChange({
      ...state,
      metaPlacements: exists
        ? state.metaPlacements.filter((p) => p !== placement)
        : [...state.metaPlacements, placement],
    });
  };

  const toggleCustomAudience = (externalId: string) => {
    const exists = state.metaCustomAudienceIds.includes(externalId);
    onChange({
      ...state,
      metaCustomAudienceIds: exists
        ? state.metaCustomAudienceIds.filter((id) => id !== externalId)
        : [...state.metaCustomAudienceIds, externalId],
    });
  };

  const handlePickTargetingOption = (opt: { id: string; name: string }) => {
    if (targetingType === 'INTEREST') {
      if (state.metaInterests.some((i) => i.id === opt.id)) return;
      onChange({
        ...state,
        metaInterests: [...state.metaInterests, { id: opt.id, name: opt.name }],
      });
      return;
    }
    if (targetingType === 'BEHAVIOR') {
      if (state.metaBehaviors.some((b) => b.id === opt.id)) return;
      onChange({
        ...state,
        metaBehaviors: [...state.metaBehaviors, { id: opt.id, name: opt.name }],
      });
      return;
    }
    const iso = opt.id.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(iso)) {
      if (!state.geoTargets.includes(iso)) {
        onChange({ ...state, geoTargets: [...state.geoTargets, iso] });
      }
      return;
    }
    toast.info(`Selected geo "${opt.name}" (${opt.id}). Enter 2-letter country ISO codes above.`);
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title="Step 3 · Ad Set Delivery, Audience & Placements"
        description="Configure Meta optimization goal, demographics, custom audiences, placements, and Graph API targeting IDs"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="adset-name">Ad Set Name</Label>
            <Input
              id="adset-name"
              value={state.adGroupName}
              onChange={(e) => onChange({ ...state, adGroupName: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Optimization Goal</Label>
            <Select
              value={state.metaOptimizationGoal}
              onValueChange={(v) => onChange({ ...state, metaOptimizationGoal: v })}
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
              value={state.metaBillingEvent}
              onValueChange={(v) => onChange({ ...state, metaBillingEvent: v })}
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

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="meta-geo">Geo Countries (ISO codes)</Label>
            <Input
              id="meta-geo"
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
            <Label>Gender</Label>
            <Select
              value={state.metaGenders[0] ?? 'ALL'}
              onValueChange={(v) => onChange({ ...state, metaGenders: [v] })}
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
              value={state.metaAgeMin}
              onChange={(e) => onChange({ ...state, metaAgeMin: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="age-max">Age Max</Label>
            <Input
              id="age-max"
              type="number"
              min={18}
              max={65}
              value={state.metaAgeMax}
              onChange={(e) => onChange({ ...state, metaAgeMax: Number(e.target.value) })}
            />
          </div>
        </div>

        {metaAudiences.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-border pt-4">
            <Label>Custom & Lookalike Audiences ({state.metaCustomAudienceIds.length} selected)</Label>
            <div className="flex flex-wrap gap-2">
              {metaAudiences.map((aud) => {
                const selected = state.metaCustomAudienceIds.includes(aud.externalId);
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
              const checked = state.metaPlacements.includes(p);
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
            <div className="relative min-w-[240px] flex-1 max-w-md">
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

          {state.metaInterests.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">Selected Interests</div>
              <div className="flex flex-wrap gap-1.5">
                {state.metaInterests.map((interest) => (
                  <Badge key={interest.id} variant="secondary" className="gap-1.5 text-xs">
                    <span>{interest.name}</span>
                    <span className="font-mono text-[10px] opacity-70">#{interest.id}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          metaInterests: state.metaInterests.filter((i) => i.id !== interest.id),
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

          {state.metaBehaviors.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">Selected Behaviors</div>
              <div className="flex flex-wrap gap-1.5">
                {state.metaBehaviors.map((behavior) => (
                  <Badge key={behavior.id} variant="outline" className="gap-1.5 text-xs">
                    <span>{behavior.name}</span>
                    <span className="font-mono text-[10px] opacity-70">#{behavior.id}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          metaBehaviors: state.metaBehaviors.filter((b) => b.id !== behavior.id),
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
