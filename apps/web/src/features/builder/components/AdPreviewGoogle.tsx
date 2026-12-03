import { CheckCircle2, Globe } from 'lucide-react';
import React from 'react';
import { cn } from '@/shared/utils/cn';

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'www.globalbrand.com.bd';
  }
}

export function AdPreviewGoogle({
  headlines,
  descriptions,
  finalUrl,
}: {
  headlines: string[];
  descriptions: string[];
  finalUrl: string;
}): React.ReactElement {
  const cleanHeadlines = headlines.map((h) => h.trim()).filter(Boolean);
  const cleanDescriptions = descriptions.map((d) => d.trim()).filter(Boolean);
  const domain = extractDomain(finalUrl);

  const previewHeadline =
    cleanHeadlines.slice(0, 3).join(' | ') || 'Your Google Search Ad Headline';
  const previewDesc =
    cleanDescriptions.slice(0, 2).join(' ') ||
    'Add at least 2 descriptions (up to 90 chars each) to preview your Responsive Search Ad.';

  const headlinesOk =
    cleanHeadlines.length >= 3 &&
    cleanHeadlines.length <= 15 &&
    cleanHeadlines.every((h) => h.length <= 30);
  const descriptionsOk =
    cleanDescriptions.length >= 2 &&
    cleanDescriptions.length <= 4 &&
    cleanDescriptions.every((d) => d.length <= 90);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
        <div className="mb-1 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">Sponsored</span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            <Globe className="h-3 w-3" />
            {domain}
          </span>
        </div>

        <div className="text-base font-medium leading-snug text-blue-500">
          {previewHeadline}
        </div>

        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {previewDesc}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px]">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded border px-2 py-0.5',
            headlinesOk
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-500',
          )}
        >
          <CheckCircle2 className="h-3 w-3" />
          Headlines: {cleanHeadlines.length}/15 (min 3, ≤30 chars)
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded border px-2 py-0.5',
            descriptionsOk
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-500',
          )}
        >
          <CheckCircle2 className="h-3 w-3" />
          Descriptions: {cleanDescriptions.length}/4 (min 2, ≤90 chars)
        </span>
      </div>
    </div>
  );
}
