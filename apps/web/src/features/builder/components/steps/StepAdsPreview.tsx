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
        title={`Step 4 · Google ${state.googleChannelType.replace(/_/g, ' ')} Creative & Preview`}
        description="Configure headlines, descriptions, destination URLs, and uploaded asset IDs"
      >
        <GoogleAdsCreativeSection state={state} onChange={onChange} />
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title="Step 4 · Meta Ad Creative & Feed Preview"
      description="Upload real images/videos, pick existing media hashes, build Carousels, or select from library"
    >
      <MetaCreativeSection state={state} creatives={creatives} onChange={onChange} />
    </SectionCard>
  );
}
