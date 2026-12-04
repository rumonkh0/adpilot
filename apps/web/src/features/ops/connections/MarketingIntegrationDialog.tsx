import {
  MarketingOAuthCredentialsSchema,
  type DbMode,
  type MarketingIntegrationItem,
  type MarketingProvider,
} from '@adpilot/shared';
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { useUpsertMarketingIntegrationMutation } from './queries';

export function MarketingIntegrationDialog({
  open,
  onOpenChange,
  provider,
  existing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: MarketingProvider | null;
  existing: MarketingIntegrationItem | null;
}): React.ReactElement {
  const upsertMutation = useUpsertMarketingIntegrationMutation();

  const [label, setLabel] = useState('');
  const [mode, setMode] = useState<DbMode>('DEMO');
  const [externalPropertyId, setExternalPropertyId] = useState('');
  const [includeCredentials, setIncludeCredentials] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !provider) return;
    setErrorMsg(null);
    setIncludeCredentials(false);
    setClientId('');
    setClientSecret('');
    setRefreshToken('');
    setLabel(
      existing?.label ??
        (provider === 'GA4' ? 'Google Analytics 4' : 'Google Search Console'),
    );
    setMode(existing?.mode ?? 'DEMO');
    setExternalPropertyId(
      existing?.externalPropertyId ??
        (provider === 'GA4' ? '334455667' : 'https://www.globalbrand.com.bd/'),
    );
  }, [open, provider, existing]);

  if (!provider) {
    return <></>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let credentials:
      | { clientId: string; clientSecret: string; refreshToken: string }
      | undefined;

    if (includeCredentials) {
      const parsed = MarketingOAuthCredentialsSchema.safeParse({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
        refreshToken: refreshToken.trim(),
      });
      if (!parsed.success) {
        setErrorMsg(
          'All OAuth fields (Client ID, Client Secret, Refresh Token) are required when saving credentials.',
        );
        return;
      }
      credentials = parsed.data;
    }

    try {
      await upsertMutation.mutateAsync({
        provider,
        body: {
          label: label.trim() || undefined,
          mode,
          externalPropertyId: externalPropertyId.trim() || undefined,
          ...(credentials ? { credentials } : {}),
        },
      });
      toast.success(`${provider} integration saved & encrypted.`);
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(isApiError(err) ? `${err.message} (${err.code})` : 'Failed to save integration.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Configure {provider === 'GA4' ? 'Google Analytics 4 (GA4)' : 'Google Search Console (GSC)'}
          </DialogTitle>
          <DialogDescription>
            Store property ID / site URL and AES-256-GCM encrypted OAuth credentials.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
          {errorMsg && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-400">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mkt-label">Label</Label>
              <Input
                id="mkt-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mkt-mode">Mode</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as DbMode)}>
                <SelectTrigger id="mkt-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DEMO">DEMO (Deterministic Mock)</SelectItem>
                  <SelectItem value="LIVE">LIVE (Google OAuth API)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mkt-prop">
              {provider === 'GA4' ? 'GA4 Property ID (numeric)' : 'Search Console Site URL'}
            </Label>
            <Input
              id="mkt-prop"
              value={externalPropertyId}
              onChange={(e) => setExternalPropertyId(e.target.value)}
              placeholder={
                provider === 'GA4' ? '334455667' : 'https://www.globalbrand.com.bd/'
              }
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-foreground">
            <input
              type="checkbox"
              checked={includeCredentials}
              onChange={(e) => setIncludeCredentials(e.target.checked)}
              className="rounded border-input"
            />
            <span>Update encrypted Google OAuth credentials (write-only)</span>
          </label>

          {includeCredentials && (
            <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
              <div className="space-y-1.5">
                <Label htmlFor="mkt-cid">OAuth Client ID</Label>
                <Input
                  id="mkt-cid"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="123456.apps.googleusercontent.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mkt-csec">OAuth Client Secret</Label>
                <Input
                  id="mkt-csec"
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="GOCSPX-..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mkt-rtok">OAuth Refresh Token</Label>
                <Input
                  id="mkt-rtok"
                  type="password"
                  value={refreshToken}
                  onChange={(e) => setRefreshToken(e.target.value)}
                  placeholder="1//0..."
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={upsertMutation.isPending}>
              {upsertMutation.isPending ? 'Saving…' : 'Save Integration'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
