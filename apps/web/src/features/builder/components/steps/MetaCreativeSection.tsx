import { Plus, Trash2 } from 'lucide-react';
import React from 'react';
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
  createDefaultMetaAd,
  createDefaultMetaAdSet,
  nextLocalDraftKey,
  type BuilderState,
  type CreativeItem,
  type MetaAdDraft,
  type MetaCarouselCard,
  type MetaCreativeFormat,
} from '../../model';
import { useBuilderCatalogs } from '../../queries';
import { AdPreviewMeta } from '../AdPreviewMeta';
import { GroupTabsBar } from '../GroupTabsBar';
import { MediaAssetPicker } from '../MediaAssetPicker';

const META_CTAS = [
  'SHOP_NOW',
  'LEARN_MORE',
  'SIGN_UP',
  'BUY_NOW',
  'GET_OFFER',
  'CONTACT_US',
  'SUBSCRIBE',
  'DOWNLOAD',
] as const;

export function MetaCreativeSection({
  state,
  creatives,
  onChange,
}: {
  state: BuilderState;
  creatives: CreativeItem[];
  onChange: (next: BuilderState) => void;
}): React.ReactElement {
  const setIdx = Math.min(state.activeGroupIndex, Math.max(0, state.metaAdSets.length - 1));
  const activeSet = state.metaAdSets[setIdx] ?? createDefaultMetaAdSet(1);
  const adIdx = Math.min(state.activeAdIndex, Math.max(0, activeSet.ads.length - 1));
  const activeAd = activeSet.ads[adIdx] ?? createDefaultMetaAd(1);

  const catalogsQuery = useBuilderCatalogs(
    state.accountId,
    activeAd.creativeType === 'DYNAMIC_CATALOG' || Boolean(state.metaCatalogId),
  );
  const catalogs = catalogsQuery.data?.data ?? [];
  const activeCatalog = catalogs.find((c) => c.externalId === state.metaCatalogId) ?? catalogs[0];
  const productSets = Array.isArray(activeCatalog?.productSets) ? activeCatalog.productSets : [];

  const updateAd = (patch: Partial<MetaAdDraft>) => {
    onChange({
      ...state,
      metaAdSets: state.metaAdSets.map((s, si) =>
        si === setIdx
          ? { ...s, ads: s.ads.map((a, ai) => (ai === adIdx ? { ...a, ...patch } : a)) }
          : s,
      ),
    });
  };

  const updateCard = (idx: number, patch: Partial<MetaCarouselCard>) => {
    const next = activeAd.carouselCards.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    updateAd({ carouselCards: next });
  };

  const addCarouselCard = () => {
    if (activeAd.carouselCards.length >= 10) return;
    updateAd({
      carouselCards: [
        ...activeAd.carouselCards,
        {
          headline: `Card ${activeAd.carouselCards.length + 1}`,
          description: '',
          linkUrl: activeAd.linkUrl,
          mediaRef: '',
          callToAction: activeAd.callToAction,
        },
      ],
    });
  };

  const pickedLibCreative = creatives.find((c) => c.id === activeAd.selectedCreativeId);

  return (
    <div>
      <div className="mb-4 space-y-2">
        {state.metaAdSets.length > 1 && (
          <GroupTabsBar
            entityLabel="Ad Set"
            canModify={false}
            items={state.metaAdSets.map((s) => ({
              id: s.id,
              label: s.name,
              badge: `${s.ads.length} ad${s.ads.length === 1 ? '' : 's'}`,
            }))}
            activeIndex={setIdx}
            onSelect={(idx) => onChange({ ...state, activeGroupIndex: idx, activeAdIndex: 0 })}
            onAdd={() => undefined}
            onRemove={() => undefined}
          />
        )}

        <GroupTabsBar
          entityLabel="Ad"
          items={activeSet.ads.map((a, i) => ({
            id: a.id,
            label: a.name || `Ad ${i + 1}`,
            badge: a.selectedCreativeId ? 'LIB' : a.creativeType,
          }))}
          activeIndex={adIdx}
          onSelect={(idx) => onChange({ ...state, activeAdIndex: idx })}
          onAdd={() => {
            const newAd = createDefaultMetaAd(activeSet.ads.length + 1);
            onChange({
              ...state,
              metaAdSets: state.metaAdSets.map((s, si) =>
                si === setIdx ? { ...s, ads: [...s.ads, newAd] } : s,
              ),
              activeAdIndex: activeSet.ads.length,
            });
          }}
          onDuplicate={(idx) => {
            const src = activeSet.ads[idx];
            if (!src) return;
            const clone: MetaAdDraft = {
              ...src,
              id: nextLocalDraftKey('mad'),
              name: `${src.name} (Copy)`,
              carouselCards: src.carouselCards.map((c) => ({ ...c })),
            };
            onChange({
              ...state,
              metaAdSets: state.metaAdSets.map((s, si) =>
                si === setIdx ? { ...s, ads: [...s.ads, clone] } : s,
              ),
              activeAdIndex: activeSet.ads.length,
            });
          }}
          onRemove={(idx) => {
            const nextAds = activeSet.ads.filter((_, i) => i !== idx);
            onChange({
              ...state,
              metaAdSets: state.metaAdSets.map((s, si) =>
                si === setIdx ? { ...s, ads: nextAds } : s,
              ),
              activeAdIndex: Math.max(0, Math.min(idx, nextAds.length - 1)),
            });
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="meta-ad-name">Ad Name</Label>
            <Input
              id="meta-ad-name"
              value={activeAd.name}
              onChange={(e) => updateAd({ name: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Existing Library Creative (optional)</Label>
            <Select
              value={activeAd.selectedCreativeId || 'INLINE'}
              onValueChange={(v) => updateAd({ selectedCreativeId: v === 'INLINE' ? '' : v })}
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

          {!activeAd.selectedCreativeId && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Format</Label>
                  <Select
                    value={activeAd.creativeType}
                    onValueChange={(v) =>
                      updateAd({ creativeType: v as MetaCreativeFormat })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="IMAGE">Single Image</SelectItem>
                      <SelectItem value="VIDEO">Video</SelectItem>
                      <SelectItem value="CAROUSEL">Carousel (2–10 Cards)</SelectItem>
                      <SelectItem value="DYNAMIC_CATALOG">Dynamic Catalog</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Call To Action</Label>
                  <Select
                    value={activeAd.callToAction}
                    onValueChange={(v) => updateAd({ callToAction: v })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {META_CTAS.map((cta) => (
                        <SelectItem key={cta} value={cta}>
                          {cta}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meta-primary">Primary Text</Label>
                <Input
                  id="meta-primary"
                  value={activeAd.primaryText}
                  onChange={(e) => updateAd({ primaryText: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meta-headline">Headline</Label>
                <Input
                  id="meta-headline"
                  value={activeAd.headline}
                  onChange={(e) => updateAd({ headline: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meta-link">Destination URL</Label>
                <Input
                  id="meta-link"
                  value={activeAd.linkUrl}
                  onChange={(e) => updateAd({ linkUrl: e.target.value })}
                />
              </div>

              {(activeAd.creativeType === 'IMAGE' || activeAd.creativeType === 'VIDEO') && (
                <div className="space-y-2">
                  <MediaAssetPicker
                    accountId={state.accountId}
                    kind={activeAd.creativeType === 'VIDEO' ? 'VIDEO' : 'IMAGE'}
                    label={
                      activeAd.creativeType === 'VIDEO'
                        ? 'Meta Video Asset (video_id)'
                        : 'Meta Image Asset (image_hash)'
                    }
                    hint="Upload a real file or pick from already uploaded account media"
                    selectedRefs={activeAd.mediaRef ? [activeAd.mediaRef] : []}
                    onSelectRef={(ref) => updateAd({ mediaRef: ref })}
                  />
                  <div className="space-y-1">
                    <Label htmlFor="meta-media-ref" className="text-[11px] text-muted-foreground">
                      Selected Media Ref (image_hash / video_id / https URL)
                    </Label>
                    <Input
                      id="meta-media-ref"
                      value={activeAd.mediaRef}
                      onChange={(e) => updateAd({ mediaRef: e.target.value })}
                      placeholder="Upload above or paste Meta hash / video ID / URL"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              {activeAd.creativeType === 'CAROUSEL' && (
                <div className="space-y-3 border-t border-border pt-3">
                  <div className="flex items-center justify-between">
                    <Label>Carousel Cards ({activeAd.carouselCards.length}/10)</Label>
                    {activeAd.carouselCards.length < 10 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={addCarouselCard}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Card
                      </Button>
                    )}
                  </div>

                  {activeAd.carouselCards.map((card, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-md border border-border bg-muted/15 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">Card {idx + 1}</span>
                        {activeAd.carouselCards.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateAd({
                                carouselCards: activeAd.carouselCards.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label={`Remove card ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          value={card.headline}
                          onChange={(e) => updateCard(idx, { headline: e.target.value })}
                          placeholder="Card headline"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={card.description}
                          onChange={(e) => updateCard(idx, { description: e.target.value })}
                          placeholder="Card description"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={card.linkUrl}
                          onChange={(e) => updateCard(idx, { linkUrl: e.target.value })}
                          placeholder="Card URL"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={card.mediaRef}
                          onChange={(e) => updateCard(idx, { mediaRef: e.target.value })}
                          placeholder="image_hash or public URL"
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                      <MediaAssetPicker
                        accountId={state.accountId}
                        kind="IMAGE"
                        label={`Card ${idx + 1} Image`}
                        selectedRefs={card.mediaRef ? [card.mediaRef] : []}
                        onSelectRef={(ref) => updateCard(idx, { mediaRef: ref })}
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeAd.creativeType === 'DYNAMIC_CATALOG' && (
                <div className="space-y-2 rounded-md border border-border bg-muted/15 p-3">
                  <Label htmlFor="meta-product-set">Product Set ID (Catalog DPA)</Label>
                  {productSets.length > 0 && (
                    <Select
                      value={
                        productSets.some(
                          (ps) => String(ps['id'] ?? '') === activeAd.productSetId,
                        )
                          ? activeAd.productSetId
                          : 'MANUAL'
                      }
                      onValueChange={(val) =>
                        updateAd({ productSetId: val === 'MANUAL' ? '' : val })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Choose product set" />
                      </SelectTrigger>
                      <SelectContent>
                        {productSets.map((ps) => (
                          <SelectItem key={String(ps['id'] ?? '')} value={String(ps['id'] ?? '')}>
                            {String(ps['name'] ?? ps['id'] ?? 'Product Set')}
                          </SelectItem>
                        ))}
                        <SelectItem value="MANUAL">Enter ID manually</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <Input
                    id="meta-product-set"
                    value={activeAd.productSetId}
                    onChange={(e) => updateAd({ productSetId: e.target.value })}
                    placeholder="Product Set ID from Meta Commerce Manager"
                    className="h-8 font-mono text-xs"
                  />
                </div>
              )}
            </>
          )}
        </div>

        <div className="space-y-2">
          <Label>Live Meta Feed Preview</Label>
          <AdPreviewMeta
            creativeType={pickedLibCreative?.type ?? activeAd.creativeType}
            primaryText={pickedLibCreative?.body ?? activeAd.primaryText}
            headline={pickedLibCreative?.headline ?? activeAd.headline}
            callToAction={pickedLibCreative?.callToAction ?? activeAd.callToAction}
            linkUrl={pickedLibCreative?.landingUrl ?? activeAd.linkUrl}
            mediaRef={pickedLibCreative?.mediaUrl ?? activeAd.mediaRef}
          />
        </div>
      </div>
    </div>
  );
}
