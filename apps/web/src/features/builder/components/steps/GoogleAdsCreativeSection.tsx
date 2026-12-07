import { Plus, Trash2 } from 'lucide-react';
import React from 'react';
import { Button, Input, Label } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import {
  createDefaultGoogleAd,
  createDefaultGoogleAdGroup,
  nextLocalDraftKey,
  type BuilderState,
  type GoogleAdDraft,
  type GoogleAdGroupDraft,
} from '../../model';
import { AdPreviewGoogle } from '../AdPreviewGoogle';
import { GroupTabsBar } from '../GroupTabsBar';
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
  const isPMax = ch === 'PERFORMANCE_MAX';
  const groupNoun = isPMax ? 'Asset Group' : 'Ad Group';

  const groupIdx = Math.min(state.activeGroupIndex, Math.max(0, state.googleAdGroups.length - 1));
  const activeGroup = state.googleAdGroups[groupIdx] ?? createDefaultGoogleAdGroup(1);
  const adIdx = isPMax ? 0 : Math.min(state.activeAdIndex, Math.max(0, activeGroup.ads.length - 1));
  const activeAd = activeGroup.ads[adIdx] ?? createDefaultGoogleAd(1);

  const updateGroup = (patch: Partial<GoogleAdGroupDraft>) => {
    onChange({
      ...state,
      googleAdGroups: state.googleAdGroups.map((g, i) => (i === groupIdx ? { ...g, ...patch } : g)),
    });
  };

  const updateAd = (patch: Partial<GoogleAdDraft>) => {
    updateGroup({
      ads: activeGroup.ads.map((a, i) => (i === adIdx ? { ...a, ...patch } : a)),
    });
  };

  const updateHeadline = (idx: number, val: string) => {
    const next = [...activeAd.headlines];
    next[idx] = val;
    updateAd({ headlines: next });
  };

  const updateDescription = (idx: number, val: string) => {
    const next = [...activeAd.descriptions];
    next[idx] = val;
    updateAd({ descriptions: next });
  };

  const renderTabs = () => (
    <div className="mb-4 space-y-2">
      {state.googleAdGroups.length > 1 && (
        <GroupTabsBar
          entityLabel={groupNoun}
          canModify={false}
          items={state.googleAdGroups.map((g) => ({
            id: g.id,
            label: g.name,
            badge: `${g.ads.length} ad${g.ads.length === 1 ? '' : 's'}`,
          }))}
          activeIndex={groupIdx}
          onSelect={(idx) => onChange({ ...state, activeGroupIndex: idx, activeAdIndex: 0 })}
          onAdd={() => undefined}
          onRemove={() => undefined}
        />
      )}

      {!isPMax && (
        <GroupTabsBar
          entityLabel="Ad"
          items={activeGroup.ads.map((a, i) => ({
            id: a.id,
            label: a.name || `Ad ${i + 1}`,
          }))}
          activeIndex={adIdx}
          onSelect={(idx) => onChange({ ...state, activeAdIndex: idx })}
          onAdd={() => {
            const newAd = createDefaultGoogleAd(activeGroup.ads.length + 1);
            updateGroup({ ads: [...activeGroup.ads, newAd] });
            onChange({
              ...state,
              googleAdGroups: state.googleAdGroups.map((g, i) =>
                i === groupIdx ? { ...g, ads: [...g.ads, newAd] } : g,
              ),
              activeAdIndex: activeGroup.ads.length,
            });
          }}
          onDuplicate={(idx) => {
            const src = activeGroup.ads[idx];
            if (!src) return;
            const clone: GoogleAdDraft = {
              ...src,
              id: nextLocalDraftKey('gad'),
              name: `${src.name} (Copy)`,
            };
            onChange({
              ...state,
              googleAdGroups: state.googleAdGroups.map((g, i) =>
                i === groupIdx ? { ...g, ads: [...g.ads, clone] } : g,
              ),
              activeAdIndex: activeGroup.ads.length,
            });
          }}
          onRemove={(idx) => {
            const nextAds = activeGroup.ads.filter((_, i) => i !== idx);
            onChange({
              ...state,
              googleAdGroups: state.googleAdGroups.map((g, i) =>
                i === groupIdx ? { ...g, ads: nextAds } : g,
              ),
              activeAdIndex: Math.max(0, Math.min(idx, nextAds.length - 1)),
            });
          }}
        />
      )}
    </div>
  );

  if (ch === 'SHOPPING') {
    return (
      <div>
        {renderTabs()}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="google-ad-name">Ad Name</Label>
              <Input
                id="google-ad-name"
                value={activeAd.name}
                onChange={(e) => updateAd({ name: e.target.value })}
              />
            </div>
            <p className="rounded-md border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
              Google Shopping Product Ads automatically pull SKUs, prices, and images from Merchant
              Center ID <strong>{state.googleMerchantId || '(not set in Step 1)'}</strong>.
              {state.googleFeedLabel && <> Feed label <strong>{state.googleFeedLabel}</strong>.</>}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="shopping-final-url">Store Fallback URL</Label>
              <Input
                id="shopping-final-url"
                value={activeAd.finalUrl}
                onChange={(e) => updateAd({ finalUrl: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Shopping Ad Summary</Label>
            <AdPreviewGoogle
              headlines={['Product Feed Auto-Generated', activeAd.businessName || 'Global Brand']}
              descriptions={['Live product titles and pricing synced from Google Merchant Center.']}
              finalUrl={activeAd.finalUrl}
            />
          </div>
        </div>
      </div>
    );
  }

  if (ch === 'VIDEO') {
    return (
      <div>
        {renderTabs()}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="google-ad-name">Ad Name</Label>
              <Input
                id="google-ad-name"
                value={activeAd.name}
                onChange={(e) => updateAd({ name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="yt-video-url">YouTube Video URL</Label>
              <Input
                id="yt-video-url"
                value={activeAd.youtubeVideoUrl}
                onChange={(e) => updateAd({ youtubeVideoUrl: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="yt-headline">Short Headline</Label>
              <Input
                id="yt-headline"
                value={activeAd.headlines[0] ?? ''}
                onChange={(e) => updateHeadline(0, e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="yt-long-headline">Long Headline</Label>
              <Input
                id="yt-long-headline"
                value={activeAd.longHeadline}
                onChange={(e) => updateAd({ longHeadline: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="yt-description">Description</Label>
              <Input
                id="yt-description"
                value={activeAd.descriptions[0] ?? ''}
                onChange={(e) => updateDescription(0, e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="yt-final-url">Final Landing URL</Label>
              <Input
                id="yt-final-url"
                value={activeAd.finalUrl}
                onChange={(e) => updateAd({ finalUrl: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>YouTube Video Companion Preview</Label>
            <AdPreviewGoogle
              headlines={[activeAd.headlines[0] ?? 'Watch Now', activeAd.longHeadline]}
              descriptions={[activeAd.descriptions[0] ?? 'Learn more']}
              finalUrl={activeAd.finalUrl}
            />
          </div>
        </div>
      </div>
    );
  }

  const isDisplayOrPmax = ch === 'DISPLAY' || isPMax;
  const maxHeadlines = ch === 'DISPLAY' ? 5 : 15;
  const maxDescriptions = ch === 'DISPLAY' ? 5 : 4;

  return (
    <div>
      {renderTabs()}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {!isPMax && (
            <div className="space-y-1.5">
              <Label htmlFor="google-ad-name">Ad Name</Label>
              <Input
                id="google-ad-name"
                value={activeAd.name}
                onChange={(e) => updateAd({ name: e.target.value })}
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>
                Headlines ({activeAd.headlines.length}/{maxHeadlines})
              </Label>
              {activeAd.headlines.length < maxHeadlines && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => updateAd({ headlines: [...activeAd.headlines, ''] })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Headline
                </Button>
              )}
            </div>
            {activeAd.headlines.map((h, idx) => (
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
                {activeAd.headlines.length > (ch === 'DISPLAY' ? 1 : 3) && (
                  <button
                    type="button"
                    onClick={() =>
                      updateAd({ headlines: activeAd.headlines.filter((_, i) => i !== idx) })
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
                  value={activeAd.longHeadline}
                  onChange={(e) => updateAd({ longHeadline: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="google-biz-name">Business Name (&lt;=25 chars)</Label>
                <Input
                  id="google-biz-name"
                  value={activeAd.businessName}
                  onChange={(e) => updateAd({ businessName: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>
                Descriptions ({activeAd.descriptions.length}/{maxDescriptions})
              </Label>
              {activeAd.descriptions.length < maxDescriptions && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => updateAd({ descriptions: [...activeAd.descriptions, ''] })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Description
                </Button>
              )}
            </div>
            {activeAd.descriptions.map((d, idx) => (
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
              value={activeAd.finalUrl}
              onChange={(e) => updateAd({ finalUrl: e.target.value })}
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
                selectedRefs={activeAd.marketingImageAssetIds}
                onToggleMultiRef={(ref) =>
                  updateAd({ marketingImageAssetIds: toggleId(activeAd.marketingImageAssetIds, ref) })
                }
              />
              <MediaAssetPicker
                accountId={state.accountId}
                kind="IMAGE"
                multiple
                label="Square Marketing Images (1:1)"
                hint="Required for Responsive Display & Performance Max"
                selectedRefs={activeAd.squareMarketingImageAssetIds}
                onToggleMultiRef={(ref) =>
                  updateAd({
                    squareMarketingImageAssetIds: toggleId(
                      activeAd.squareMarketingImageAssetIds,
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
                selectedRefs={activeAd.logoAssetIds}
                onToggleMultiRef={(ref) =>
                  updateAd({ logoAssetIds: toggleId(activeAd.logoAssetIds, ref) })
                }
              />
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>Live Google Ad Preview</Label>
          <AdPreviewGoogle
            headlines={activeAd.headlines}
            descriptions={activeAd.descriptions}
            finalUrl={activeAd.finalUrl}
          />
        </div>
      </div>
    </div>
  );
}
