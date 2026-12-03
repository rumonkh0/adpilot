import { Plus, Trash2 } from 'lucide-react';
import React from 'react';
import { SectionCard } from '@/shared/patterns';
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
import { cn } from '@/shared/utils/cn';
import type { BuilderState } from '../../model';
import { useCreativesLibrary } from '../../queries';
import { AdPreviewGoogle } from '../AdPreviewGoogle';
import { AdPreviewMeta } from '../AdPreviewMeta';

export function StepAdsPreview({
  state,
  onChange,
}: {
  state: BuilderState;
  onChange: (next: BuilderState) => void;
}): React.ReactElement {
  const creativesQuery = useCreativesLibrary({
    accountId: state.accountId,
    platform: state.platform,
  });
  const creatives = creativesQuery.data?.pages.flatMap((p) => p.data) ?? [];

  if (state.kind === 'AD_GROUP') {
    return (
      <SectionCard
        title="Step 4 · Ads & Creative Preview"
        description="Standalone Ad Group / Ad Set drafts contain targeting and budget only"
      >
        <p className="text-xs text-muted-foreground">
          You can add ads after publishing this Ad Group / Ad Set or create a full Campaign tree.
          Proceed to review and save your draft.
        </p>
      </SectionCard>
    );
  }

  if (state.kind === 'AD') {
    const picked = creatives.find((c) => c.id === state.selectedCreativeId);
    return (
      <SectionCard
        title="Step 4 · Select Creative"
        description="Attach an existing creative asset from your library"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="standalone-ad-name">Ad Name</Label>
              <Input
                id="standalone-ad-name"
                value={state.adName}
                onChange={(e) => onChange({ ...state, adName: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Creative Asset</Label>
              <Select
                value={state.selectedCreativeId}
                onValueChange={(v) => onChange({ ...state, selectedCreativeId: v })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose a creative from library" />
                </SelectTrigger>
                <SelectContent>
                  {creatives.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            {state.platform === 'GOOGLE' ? (
              <AdPreviewGoogle
                headlines={[picked?.headline ?? 'Official Global Brand Store']}
                descriptions={[picked?.body ?? 'Creative body preview']}
                finalUrl={picked?.landingUrl ?? 'https://www.globalbrand.com.bd/'}
              />
            ) : (
              <AdPreviewMeta
                creativeType={picked?.type ?? 'IMAGE'}
                primaryText={picked?.body ?? ''}
                headline={picked?.headline ?? picked?.name ?? 'Select a creative'}
                callToAction={picked?.callToAction ?? 'SHOP_NOW'}
                linkUrl={picked?.landingUrl ?? 'https://www.globalbrand.com.bd/'}
              />
            )}
          </div>
        </div>
      </SectionCard>
    );
  }

  if (state.platform === 'GOOGLE') {
    const updateHeadline = (idx: number, val: string) => {
      const next = [...state.googleHeadlines];
      next[idx] = val;
      onChange({ ...state, googleHeadlines: next });
    };

    const updateDescription = (idx: number, val: string) => {
      const next = [...state.googleDescriptions];
      next[idx] = val;
      onChange({ ...state, googleDescriptions: next });
    };

    return (
      <SectionCard
        title="Step 4 · Responsive Search Ad & Live SERP Preview"
        description="Google requires 3–15 headlines (≤30 chars) and 2–4 descriptions (≤90 chars)"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Headlines ({state.googleHeadlines.length}/15)</Label>
                {state.googleHeadlines.length < 15 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      onChange({
                        ...state,
                        googleHeadlines: [...state.googleHeadlines, ''],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Headline
                  </Button>
                )}
              </div>
              {state.googleHeadlines.map((h, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={h}
                    onChange={(e) => updateHeadline(idx, e.target.value)}
                    placeholder={`Headline ${idx + 1}`}
                    className={cn('h-8 text-xs', h.length > 30 && 'border-rose-500')}
                  />
                  <span
                    className={cn(
                      'w-10 text-right font-mono text-[11px] tabular-nums',
                      h.length > 30 ? 'text-rose-500' : 'text-muted-foreground',
                    )}
                  >
                    {h.length}/30
                  </span>
                  {state.googleHeadlines.length > 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          googleHeadlines: state.googleHeadlines.filter((_, i) => i !== idx),
                        })
                      }
                      aria-label="Remove headline"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-rose-500" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Descriptions ({state.googleDescriptions.length}/4)</Label>
                {state.googleDescriptions.length < 4 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      onChange({
                        ...state,
                        googleDescriptions: [...state.googleDescriptions, ''],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Description
                  </Button>
                )}
              </div>
              {state.googleDescriptions.map((d, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={d}
                    onChange={(e) => updateDescription(idx, e.target.value)}
                    placeholder={`Description ${idx + 1}`}
                    className={cn('h-8 text-xs', d.length > 90 && 'border-rose-500')}
                  />
                  <span
                    className={cn(
                      'w-10 text-right font-mono text-[11px] tabular-nums',
                      d.length > 90 ? 'text-rose-500' : 'text-muted-foreground',
                    )}
                  >
                    {d.length}/90
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rsa-final-url">Final Landing URL</Label>
              <Input
                id="rsa-final-url"
                value={state.googleFinalUrl}
                onChange={(e) => onChange({ ...state, googleFinalUrl: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Live Google Search Preview</Label>
            <AdPreviewGoogle
              headlines={state.googleHeadlines}
              descriptions={state.googleDescriptions}
              finalUrl={state.googleFinalUrl}
            />
          </div>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title="Step 4 · Meta Ad Creative & Feed Preview"
      description="Compose inline creative or select a saved asset from your Creative Library"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="meta-ad-name">Ad Name</Label>
            <Input
              id="meta-ad-name"
              value={state.adName}
              onChange={(e) => onChange({ ...state, adName: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Existing Library Creative (optional)</Label>
            <Select
              value={state.selectedCreativeId || 'INLINE'}
              onValueChange={(v) =>
                onChange({ ...state, selectedCreativeId: v === 'INLINE' ? '' : v })
              }
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="INLINE">Compose Inline Creative</SelectItem>
                {creatives.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!state.selectedCreativeId && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Format</Label>
                  <Select
                    value={state.metaCreativeType}
                    onValueChange={(v) =>
                      onChange({
                        ...state,
                        metaCreativeType: v as 'IMAGE' | 'VIDEO' | 'CAROUSEL',
                      })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="IMAGE">IMAGE</SelectItem>
                      <SelectItem value="VIDEO">VIDEO</SelectItem>
                      <SelectItem value="CAROUSEL">CAROUSEL</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="meta-cta">Call To Action</Label>
                  <Input
                    id="meta-cta"
                    value={state.metaCta}
                    onChange={(e) => onChange({ ...state, metaCta: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meta-primary">Primary Text</Label>
                <Input
                  id="meta-primary"
                  value={state.metaPrimaryText}
                  onChange={(e) => onChange({ ...state, metaPrimaryText: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meta-headline">Headline</Label>
                <Input
                  id="meta-headline"
                  value={state.metaHeadline}
                  onChange={(e) => onChange({ ...state, metaHeadline: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meta-link">Link URL</Label>
                <Input
                  id="meta-link"
                  value={state.metaLinkUrl}
                  onChange={(e) => onChange({ ...state, metaLinkUrl: e.target.value })}
                />
              </div>
            </>
          )}
        </div>

        <div className="space-y-2">
          <Label>Live Meta Feed Preview</Label>
          <AdPreviewMeta
            creativeType={state.metaCreativeType}
            primaryText={state.metaPrimaryText}
            headline={state.metaHeadline}
            callToAction={state.metaCta}
            linkUrl={state.metaLinkUrl}
            mediaRef={state.metaMediaRef}
          />
        </div>
      </div>
    </SectionCard>
  );
}
