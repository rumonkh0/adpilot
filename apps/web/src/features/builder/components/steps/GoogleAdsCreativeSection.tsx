import { Plus, Trash2 } from 'lucide-react';
import React from 'react';
import { Button, Input, Label } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import type { BuilderState } from '../../model';
import { AdPreviewGoogle } from '../AdPreviewGoogle';
import { MediaAssetPicker } from '../MediaAssetPicker';

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function GoogleAdsCreativeSection({
  state,
  onChange,
}: {
  state: BuilderState;
  onChange: (next: BuilderState) => void;
}): React.ReactElement {
  const ch = state.googleChannelType;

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

  if (ch === 'SHOPPING') {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="rounded-md border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
            Google Shopping Product Ads automatically pull SKUs, prices, and images from Merchant
            Center ID <strong>{state.googleMerchantId || '(not set in Step 1)'}</strong> for{' '}
            <strong>{state.googleSalesCountry || 'BD'}</strong>.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="shopping-final-url">Store Fallback URL</Label>
            <Input
              id="shopping-final-url"
              value={state.googleFinalUrl}
              onChange={(e) => onChange({ ...state, googleFinalUrl: e.target.value })}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Shopping Ad Summary</Label>
          <AdPreviewGoogle
            headlines={['Product Feed Auto-Generated', state.googleBusinessName || 'Global Brand']}
            descriptions={['Live product titles and pricing synced from Google Merchant Center.']}
            finalUrl={state.googleFinalUrl}
          />
        </div>
      </div>
    );
  }

  if (ch === 'VIDEO') {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="yt-video-url">YouTube Video URL</Label>
            <Input
              id="yt-video-url"
              value={state.googleYoutubeVideoUrl}
              onChange={(e) => onChange({ ...state, googleYoutubeVideoUrl: e.target.value })}
              placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="yt-headline">Short Headline</Label>
            <Input
              id="yt-headline"
              value={state.googleHeadlines[0] ?? ''}
              onChange={(e) => updateHeadline(0, e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="yt-long-headline">Long Headline</Label>
            <Input
              id="yt-long-headline"
              value={state.googleLongHeadline}
              onChange={(e) => onChange({ ...state, googleLongHeadline: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="yt-description">Description</Label>
            <Input
              id="yt-description"
              value={state.googleDescriptions[0] ?? ''}
              onChange={(e) => updateDescription(0, e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="yt-final-url">Final Landing URL</Label>
            <Input
              id="yt-final-url"
              value={state.googleFinalUrl}
              onChange={(e) => onChange({ ...state, googleFinalUrl: e.target.value })}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label>YouTube Video Companion Preview</Label>
          <AdPreviewGoogle
            headlines={[state.googleHeadlines[0] ?? 'Watch Now', state.googleLongHeadline]}
            descriptions={[state.googleDescriptions[0] ?? 'Learn more']}
            finalUrl={state.googleFinalUrl}
          />
        </div>
      </div>
    );
  }

  const isDisplayOrPmax = ch === 'DISPLAY' || ch === 'PERFORMANCE_MAX';
  const maxHeadlines = ch === 'DISPLAY' ? 5 : 15;
  const maxDescriptions = ch === 'DISPLAY' ? 5 : 4;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>
              Headlines ({state.googleHeadlines.length}/{maxHeadlines})
            </Label>
            {state.googleHeadlines.length < maxHeadlines && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  onChange({ ...state, googleHeadlines: [...state.googleHeadlines, ''] })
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
              {state.googleHeadlines.length > (ch === 'DISPLAY' ? 1 : 3) && (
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

        {isDisplayOrPmax && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="google-long-hl">Long Headline (&lt;=90 chars)</Label>
              <Input
                id="google-long-hl"
                value={state.googleLongHeadline}
                onChange={(e) => onChange({ ...state, googleLongHeadline: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="google-biz-name">Business Name (&lt;=25 chars)</Label>
              <Input
                id="google-biz-name"
                value={state.googleBusinessName}
                onChange={(e) => onChange({ ...state, googleBusinessName: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>
              Descriptions ({state.googleDescriptions.length}/{maxDescriptions})
            </Label>
            {state.googleDescriptions.length < maxDescriptions && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  onChange({ ...state, googleDescriptions: [...state.googleDescriptions, ''] })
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

        {isDisplayOrPmax && (
          <div className="space-y-3 border-t border-border pt-3">
            <MediaAssetPicker
              accountId={state.accountId}
              kind="IMAGE"
              multiple
              label="Landscape Marketing Images (1.91:1)"
              hint="Required for Responsive Display & Performance Max"
              selectedRefs={state.googleMarketingImageAssetIds}
              onToggleMultiRef={(ref) =>
                onChange({
                  ...state,
                  googleMarketingImageAssetIds: toggleId(state.googleMarketingImageAssetIds, ref),
                })
              }
            />
            <MediaAssetPicker
              accountId={state.accountId}
              kind="IMAGE"
              multiple
              label="Square Marketing Images (1:1)"
              hint="Required for Responsive Display & Performance Max"
              selectedRefs={state.googleSquareMarketingImageAssetIds}
              onToggleMultiRef={(ref) =>
                onChange({
                  ...state,
                  googleSquareMarketingImageAssetIds: toggleId(
                    state.googleSquareMarketingImageAssetIds,
                    ref,
                  ),
                })
              }
            />
            <MediaAssetPicker
              accountId={state.accountId}
              kind="IMAGE"
              multiple
              label="Brand Logos (Optional)"
              selectedRefs={state.googleLogoAssetIds}
              onToggleMultiRef={(ref) =>
                onChange({
                  ...state,
                  googleLogoAssetIds: toggleId(state.googleLogoAssetIds, ref),
                })
              }
            />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label>Live Google Ad Preview</Label>
        <AdPreviewGoogle
          headlines={state.googleHeadlines}
          descriptions={state.googleDescriptions}
          finalUrl={state.googleFinalUrl}
        />
      </div>
    </div>
  );
}
