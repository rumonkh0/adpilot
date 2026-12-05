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
import type { BuilderState, CreativeItem, MetaCarouselCard, MetaCreativeFormat } from '../../model';
import { useBuilderCatalogs } from '../../queries';
import { AdPreviewMeta } from '../AdPreviewMeta';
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
  const catalogsQuery = useBuilderCatalogs(
    state.accountId,
    state.metaCreativeType === 'DYNAMIC_CATALOG' || Boolean(state.metaCatalogId),
  );
  const catalogs = catalogsQuery.data?.data ?? [];
  const activeCatalog = catalogs.find((c) => c.externalId === state.metaCatalogId) ?? catalogs[0];
  const productSets = Array.isArray(activeCatalog?.productSets) ? activeCatalog.productSets : [];

  const updateCard = (idx: number, patch: Partial<MetaCarouselCard>) => {
    const next = state.metaCarouselCards.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    onChange({ ...state, metaCarouselCards: next });
  };

  const addCarouselCard = () => {
    if (state.metaCarouselCards.length >= 10) return;
    onChange({
      ...state,
      metaCarouselCards: [
        ...state.metaCarouselCards,
        {
          headline: `Card ${state.metaCarouselCards.length + 1}`,
          description: '',
          linkUrl: state.metaLinkUrl,
          mediaRef: '',
          callToAction: state.metaCta,
        },
      ],
    });
  };

  const pickedLibCreative = creatives.find((c) => c.id === state.selectedCreativeId);

  return (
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
                      metaCreativeType: v as MetaCreativeFormat,
                    })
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
                  value={state.metaCta}
                  onValueChange={(v) => onChange({ ...state, metaCta: v })}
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
              <Label htmlFor="meta-link">Destination URL</Label>
              <Input
                id="meta-link"
                value={state.metaLinkUrl}
                onChange={(e) => onChange({ ...state, metaLinkUrl: e.target.value })}
              />
            </div>

            {(state.metaCreativeType === 'IMAGE' || state.metaCreativeType === 'VIDEO') && (
              <div className="space-y-2">
                <MediaAssetPicker
                  accountId={state.accountId}
                  kind={state.metaCreativeType === 'VIDEO' ? 'VIDEO' : 'IMAGE'}
                  label={
                    state.metaCreativeType === 'VIDEO'
                      ? 'Meta Video Asset (video_id)'
                      : 'Meta Image Asset (image_hash)'
                  }
                  hint="Upload a real file or pick from already uploaded account media"
                  selectedRefs={state.metaMediaRef ? [state.metaMediaRef] : []}
                  onSelectRef={(ref) => onChange({ ...state, metaMediaRef: ref })}
                />
                <div className="space-y-1">
                  <Label htmlFor="meta-media-ref" className="text-[11px] text-muted-foreground">
                    Selected Media Ref (image_hash / video_id / https URL)
                  </Label>
                  <Input
                    id="meta-media-ref"
                    value={state.metaMediaRef}
                    onChange={(e) => onChange({ ...state, metaMediaRef: e.target.value })}
                    placeholder="Upload above or paste Meta hash / video ID / URL"
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            {state.metaCreativeType === 'CAROUSEL' && (
              <div className="space-y-3 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <Label>Carousel Cards ({state.metaCarouselCards.length}/10)</Label>
                  {state.metaCarouselCards.length < 10 && (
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

                {state.metaCarouselCards.map((card, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-md border border-border bg-muted/15 p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Card {idx + 1}</span>
                      {state.metaCarouselCards.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...state,
                              metaCarouselCards: state.metaCarouselCards.filter(
                                (_, i) => i !== idx,
                              ),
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

            {state.metaCreativeType === 'DYNAMIC_CATALOG' && (
              <div className="space-y-2 rounded-md border border-border bg-muted/15 p-3">
                <Label htmlFor="meta-product-set">Product Set ID (Catalog DPA)</Label>
                {productSets.length > 0 && (
                  <Select
                    value={
                      productSets.some((ps) => String(ps['id'] ?? '') === state.metaProductSetId)
                        ? state.metaProductSetId
                        : 'MANUAL'
                    }
                    onValueChange={(val) =>
                      onChange({ ...state, metaProductSetId: val === 'MANUAL' ? '' : val })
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
                  value={state.metaProductSetId}
                  onChange={(e) => onChange({ ...state, metaProductSetId: e.target.value })}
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
          creativeType={pickedLibCreative?.type ?? state.metaCreativeType}
          primaryText={pickedLibCreative?.body ?? state.metaPrimaryText}
          headline={pickedLibCreative?.headline ?? state.metaHeadline}
          callToAction={pickedLibCreative?.callToAction ?? state.metaCta}
          linkUrl={pickedLibCreative?.landingUrl ?? state.metaLinkUrl}
          mediaRef={pickedLibCreative?.mediaUrl ?? state.metaMediaRef}
        />
      </div>
    </div>
  );
}
