import { Film, Image as ImageIcon } from 'lucide-react';
import React from 'react';
import { Badge } from '@/shared/ui';

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.toUpperCase();
  } catch {
    return 'GLOBALBRAND.COM.BD';
  }
}

export function AdPreviewMeta({
  creativeType,
  primaryText,
  headline,
  callToAction,
  linkUrl,
  mediaRef,
}: {
  creativeType: string;
  primaryText: string;
  headline: string;
  callToAction: string;
  linkUrl: string;
  mediaRef?: string;
}): React.ReactElement {
  const isImageUrl =
    Boolean(mediaRef) &&
    creativeType !== 'VIDEO' &&
    (mediaRef!.startsWith('http://') || mediaRef!.startsWith('https://'));

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-500/20 text-xs font-bold text-purple-400">
            GB
          </div>
          <div>
            <div className="text-xs font-semibold text-foreground">Global Brand</div>
            <div className="text-[10px] text-muted-foreground">Sponsored</div>
          </div>
        </div>
        <Badge variant="outline" className="text-[10px]">
          {creativeType}
        </Badge>
      </div>

      <p className="px-4 pb-3 text-xs leading-relaxed text-foreground">
        {primaryText || 'Primary ad copy appears above the media card in Facebook & Instagram feeds.'}
      </p>

      {isImageUrl ? (
        <div className="border-y border-border bg-muted/40">
          <img
            src={mediaRef}
            alt={headline || 'Meta creative preview'}
            className="h-44 w-full object-cover"
          />
        </div>
      ) : (
        <div className="flex h-44 flex-col items-center justify-center gap-1.5 border-y border-border bg-muted/40 px-4 text-center text-xs text-muted-foreground">
          {creativeType === 'VIDEO' ? (
            <Film className="h-7 w-7 text-purple-400" />
          ) : (
            <ImageIcon className="h-7 w-7 text-purple-400" />
          )}
          <span>{creativeType} Creative Preview</span>
          {mediaRef ? (
            <span className="max-w-full truncate font-mono text-[10px]">Asset: {mediaRef}</span>
          ) : (
            <span className="text-[10px] text-amber-500">No media asset attached yet</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 bg-muted/20 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-[10px] font-medium text-muted-foreground">
            {extractDomain(linkUrl)}
          </div>
          <div className="truncate text-xs font-semibold text-foreground">
            {headline || 'Headline'}
          </div>
        </div>
        <span className="shrink-0 rounded border border-border bg-secondary px-3 py-1.5 text-[11px] font-semibold text-secondary-foreground">
          {(callToAction || 'LEARN_MORE').replace(/_/g, ' ')}
        </span>
      </div>
    </div>
  );
}
