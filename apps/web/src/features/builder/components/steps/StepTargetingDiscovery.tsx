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
import { useKeywordIdeasMutation, useTargetingSearch } from '../../queries';

const META_PLACEMENT_OPTIONS = [
  'facebook_feed',
  'instagram_feed',
  'instagram_reels',
  'instagram_stories',
  'audience_network',
] as const;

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
  const [targetingQuery, setTargetingQuery] = useState('');

  const keywordIdeas = useKeywordIdeasMutation();
  const targetingSearch = useTargetingSearch(state.accountId, targetingQuery, 'INTEREST');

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
      (item) => item.text.toLowerCase() === kw.text.trim().toLowerCase() && item.matchType === kw.matchType,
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
    return (
      <div className="space-y-6">
        <SectionCard
          title="Step 3 · Ad Group, Geo & Search Keywords"
          description="Configure targeting and match types, or import live ideas from Google Keyword Planner"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="ag-name">Ad Group Name</Label>
              <Input
                id="ag-name"
                value={state.adGroupName}
                onChange={(e) => onChange({ ...state, adGroupName: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ag-bid">Max CPC Bid ({state.currency})</Label>
              <MoneyInput
                id="ag-bid"
                currency={state.currency}
                value={state.adGroupBidAmount}
                onChange={(val) => onChange({ ...state, adGroupBidAmount: val })}
              />
            </div>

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
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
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
        </SectionCard>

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
      </div>
    );
  }

  // Meta Ad Set audience & placements
  const togglePlacement = (placement: string) => {
    const exists = state.metaPlacements.includes(placement);
    onChange({
      ...state,
      metaPlacements: exists
        ? state.metaPlacements.filter((p) => p !== placement)
        : [...state.metaPlacements, placement],
    });
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title="Step 3 · Ad Set Audience & Placements"
        description="Configure Meta demographics, geo, placements, and interest targeting"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="adset-name">Ad Set Name</Label>
            <Input
              id="adset-name"
              value={state.adGroupName}
              onChange={(e) => onChange({ ...state, adGroupName: e.target.value })}
            />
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

        <div className="mt-4 space-y-2">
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
          <Label>Interest Targeting Autocomplete</Label>
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={targetingQuery}
              onChange={(e) => setTargetingQuery(e.target.value)}
              placeholder="Search Meta interests (min 2 chars, e.g. gaming, laptops)…"
              className="pl-8 text-xs"
            />
          </div>

          {targetingSearch.data && targetingSearch.data.data.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {targetingSearch.data.data.slice(0, 8).map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => {
                    if (!state.metaInterests.includes(opt.name)) {
                      onChange({
                        ...state,
                        metaInterests: [...state.metaInterests, opt.name],
                      });
                    }
                  }}
                >
                  <Plus className="h-3 w-3" />
                  {opt.name}
                </Button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {state.metaInterests.map((interest) => (
              <Badge key={interest} variant="secondary" className="gap-1.5 text-xs">
                <span>{interest}</span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...state,
                      metaInterests: state.metaInterests.filter((i) => i !== interest),
                    })
                  }
                  aria-label={`Remove ${interest}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
