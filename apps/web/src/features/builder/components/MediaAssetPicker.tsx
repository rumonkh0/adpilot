import type { MediaAssetItem } from '@adpilot/shared';
import { Check, Film, Image as ImageIcon, Link2, Upload } from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { Badge, Button, Input, Label } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import { useBuilderMedia, useUploadMediaMutation } from '../queries';

type AcceptedMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4' | 'video/quicktime';

const SUPPORTED_MIME_MAP: Record<string, AcceptedMime> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
  'video/mp4': 'video/mp4',
  'video/quicktime': 'video/quicktime',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function MediaAssetPicker({
  accountId,
  kind,
  selectedRefs,
  multiple = false,
  label,
  hint,
  onSelectRef,
  onToggleMultiRef,
  preferUrl = false,
}: {
  accountId: string;
  kind?: 'IMAGE' | 'VIDEO';
  selectedRefs: string[];
  multiple?: boolean;
  label: string;
  hint?: string;
  onSelectRef?: (ref: string, item?: MediaAssetItem) => void;
  onToggleMultiRef?: (ref: string) => void;
  preferUrl?: boolean;
}): React.ReactElement {
  const mediaQuery = useBuilderMedia(accountId, kind);
  const uploadMutation = useUploadMediaMutation();
  const [uploadMode, setUploadMode] = useState<'none' | 'file' | 'url'>('none');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [urlKind, setUrlKind] = useState<'IMAGE' | 'VIDEO'>(kind ?? 'IMAGE');

  const assets = mediaQuery.data?.data ?? [];

  const refForAsset = (item: MediaAssetItem): string =>
    preferUrl && item.url ? item.url : item.externalId;

  const handlePickAsset = (item: MediaAssetItem) => {
    const ref = refForAsset(item);
    if (multiple && onToggleMultiRef) {
      onToggleMultiRef(ref);
      return;
    }
    onSelectRef?.(ref, item);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mimeType = SUPPORTED_MIME_MAP[file.type];
    if (!mimeType) {
      toast.error('Unsupported file type. Use JPEG, PNG, WebP, MP4, or MOV.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      toast.error('File exceeds 12 MB direct upload limit; use a public URL instead.');
      return;
    }

    const derivedKind: 'IMAGE' | 'VIDEO' = mimeType.startsWith('video/') ? 'VIDEO' : 'IMAGE';
    if (kind && derivedKind !== kind) {
      toast.error(`Please upload a ${kind.toLowerCase()} file.`);
      return;
    }

    try {
      const contentBase64 = await readFileAsBase64(file);
      const created = await uploadMutation.mutateAsync({
        accountId,
        kind: derivedKind,
        name: file.name.slice(0, 200),
        mimeType,
        contentBase64,
      });
      toast.success(`Uploaded "${created.name}" (${created.externalId}).`);
      handlePickAsset(created);
      setUploadMode('none');
    } catch (err) {
      toast.error(isApiError(err) ? err.message : 'Media upload failed.');
    }
  };

  const handleUrlUpload = async () => {
    const trimmedUrl = sourceUrl.trim();
    if (!trimmedUrl) return;
    const effectiveKind = kind ?? urlKind;
    try {
      const created = await uploadMutation.mutateAsync({
        accountId,
        kind: effectiveKind,
        name: (sourceName.trim() || trimmedUrl.split('/').pop() || 'Remote Asset').slice(0, 200),
        mimeType: effectiveKind === 'VIDEO' ? 'video/mp4' : 'image/jpeg',
        sourceUrl: trimmedUrl,
      });
      toast.success(`Imported "${created.name}" (${created.externalId}).`);
      handlePickAsset(created);
      setSourceUrl('');
      setSourceName('');
      setUploadMode('none');
    } catch (err) {
      toast.error(isApiError(err) ? err.message : 'Failed to import media from URL.');
    }
  };

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/15 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label className="text-xs">{label}</Label>
          {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={uploadMode === 'file' ? 'secondary' : 'outline'}
            className="h-7 px-2 text-[11px]"
            disabled={uploadMutation.isPending}
            onClick={() => setUploadMode((m) => (m === 'file' ? 'none' : 'file'))}
          >
            <Upload className="h-3 w-3" />
            Upload File
          </Button>
          <Button
            type="button"
            size="sm"
            variant={uploadMode === 'url' ? 'secondary' : 'outline'}
            className="h-7 px-2 text-[11px]"
            disabled={uploadMutation.isPending}
            onClick={() => setUploadMode((m) => (m === 'url' ? 'none' : 'url'))}
          >
            <Link2 className="h-3 w-3" />
            From URL
          </Button>
        </div>
      </div>

      {uploadMode === 'file' && (
        <div className="flex flex-col gap-2 rounded border border-border bg-background p-2.5 text-xs">
          <Input
            type="file"
            accept={
              kind === 'VIDEO'
                ? 'video/mp4,video/quicktime'
                : kind === 'IMAGE'
                  ? 'image/jpeg,image/png,image/webp'
                  : 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime'
            }
            disabled={uploadMutation.isPending}
            onChange={(e) => void handleFileChange(e)}
            className="h-8 text-xs"
          />
          <span className="text-[11px] text-muted-foreground">
            {uploadMutation.isPending
              ? 'Uploading media asset to ad platform…'
              : 'Uploads directly via /api/v1/media/upload and returns platform image_hash / asset ID.'}
          </span>
        </div>
      )}

      {uploadMode === 'url' && (
        <div className="grid grid-cols-1 gap-2 rounded border border-border bg-background p-2.5 sm:grid-cols-[1fr_140px_auto]">
          <Input
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://cdn.example.com/banner.jpg"
            className="h-8 text-xs"
          />
          <Input
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            placeholder="Asset name (optional)"
            className="h-8 text-xs"
          />
          <div className="flex items-center gap-1.5">
            {!kind && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 px-2 text-[11px]"
                onClick={() => setUrlKind((k) => (k === 'IMAGE' ? 'VIDEO' : 'IMAGE'))}
              >
                {urlKind}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="h-8 px-2.5 text-xs"
              disabled={uploadMutation.isPending || !sourceUrl.trim()}
              onClick={() => void handleUrlUpload()}
            >
              {uploadMutation.isPending ? 'Importing…' : 'Import'}
            </Button>
          </div>
        </div>
      )}

      {mediaQuery.isLoading ? (
        <p className="text-[11px] text-muted-foreground">Loading account media library…</p>
      ) : assets.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">
          No uploaded {kind?.toLowerCase() ?? 'media'} assets on this account yet. Upload a file or
          import from URL above.
        </p>
      ) : (
        <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
          {assets.map((asset) => {
            const ref = refForAsset(asset);
            const active = selectedRefs.includes(ref) || selectedRefs.includes(asset.externalId);
            return (
              <button
                key={asset.id}
                type="button"
                onClick={() => handlePickAsset(asset)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-left text-xs transition-colors',
                  active
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background hover:bg-muted/40',
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {asset.kind === 'VIDEO' ? (
                    <Film className="h-3.5 w-3.5 shrink-0 text-purple-400" />
                  ) : (
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium">{asset.name}</div>
                    <div className="truncate font-mono text-[10px] text-muted-foreground">
                      {asset.externalId}
                    </div>
                  </div>
                </div>
                {active ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                ) : (
                  <Badge variant="outline" className="shrink-0 text-[9px]">
                    {asset.kind}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
