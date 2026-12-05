import React from 'react';
import { SectionCard } from '@/shared/patterns';
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import type { BuilderState } from '../../model';
import { useCreativesLibrary } from '../../queries';
import { AdPreviewGoogle } from '../AdPreviewGoogle';
import { AdPreviewMeta } from '../AdPreviewMeta';
import { GoogleAdsCreativeSection } from './GoogleAdsCreativeSection';
import { MetaCreativeSection } from './MetaCreativeSection';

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
    const standaloneAdName =
      state.platform === 'GOOGLE'
        ? (state.googleAdGroups[0]?.ads[0]?.name ?? '')
        : (state.metaAdSets[0]?.ads[0]?.name ?? '');
    const selectedCreativeId =
      state.platform === 'GOOGLE'
        ? (state.googleAdGroups[0]?.ads[0]?.selectedCreativeId ?? '')
        : (state.metaAdSets[0]?.ads[0]?.selectedCreativeId ?? '');

    const updateStandaloneAd = (patch: { name?: string; selectedCreativeId?: string }) => {
      if (state.platform === 'GOOGLE') {
        onChange({
          ...state,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          googleAdGroups: state.googleAdGroups.map((g, gi) =>
            gi === 0
              ? { ...g, ads: g.ads.map((a, ai) => (ai === 0 ? { ...a, ...patch } : a)) }
              : g,
          ),
        });
        return;
      }
      onChange({
        ...state,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        metaAdSets: state.metaAdSets.map((s, si) =>
          si === 0
            ? { ...s, ads: s.ads.map((a, ai) => (ai === 0 ? { ...a, ...patch } : a)) }
            : s,
        ),
      });
    };

    const picked = creatives.find((c) => c.id === selectedCreativeId);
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
                value={standaloneAdName}
                onChange={(e) => updateStandaloneAd({ name: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Creative Asset</Label>
              <Select
                value={selectedCreativeId}
                onValueChange={(v) => updateStandaloneAd({ selectedCreativeId: v })}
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
                mediaRef={picked?.mediaUrl ?? undefined}
              />
            )}
          </div>
        </div>
      </SectionCard>
    );
  }

  if (state.platform === 'GOOGLE') {
    return (
      <SectionCard
        title={`Step 4 · Google ${state.googleChannelType.replace(/_/g, ' ')} Ads & Previews`}
        description="Manage multiple ads per Ad Group and verify real-time character limits and media assets"
      >
        <GoogleAdsCreativeSection state={state} onChange={onChange} />
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title="Step 4 · Meta Ad Creatives & Feed Previews"
      description="Split-test multiple creatives per Ad Set with uploaded images/videos, Carousels, or Catalog DPA"
    >
      <MetaCreativeSection state={state} creatives={creatives} onChange={onChange} />
    </SectionCard>
  );
}
