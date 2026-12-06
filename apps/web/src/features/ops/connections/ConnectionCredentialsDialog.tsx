import {
  GoogleCredentialsInputSchema,
  MetaCredentialsInputSchema,
  type ConnectionItem,
  type DbMode,
  type Platform,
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
import { useCreateConnectionMutation, useUpdateConnectionMutation } from './queries';

export function ConnectionCredentialsDialog({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: ConnectionItem | null;
}): React.ReactElement {
  const createMutation = useCreateConnectionMutation();
  const updateMutation = useUpdateConnectionMutation();

  const [platform, setPlatform] = useState<Platform>('GOOGLE');
  const [label, setLabel] = useState('');
  const [mode, setMode] = useState<DbMode>('DEMO');
  const [includeCredentials, setIncludeCredentials] = useState(false);

  // Google credential inputs (write-only, never stored in cache/URL/logs)
  const [gClientId, setGClientId] = useState('');
  const [gClientSecret, setGClientSecret] = useState('');
  const [gRefreshToken, setGRefreshToken] = useState('');
  const [gDeveloperToken, setGDeveloperToken] = useState('');
  const [gCustomerId, setGCustomerId] = useState('');
  const [gLoginCustomerId, setGLoginCustomerId] = useState('');

  // Meta credential inputs (write-only)
  const [mAppId, setMAppId] = useState('');
  const [mAppSecret, setMAppSecret] = useState('');
  const [mSystemToken, setMSystemToken] = useState('');
  const [mAdAccountId, setMAdAccountId] = useState('');
  const [mConversionActionType, setMConversionActionType] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setIncludeCredentials(false);
    setGClientId('');
    setGClientSecret('');
    setGRefreshToken('');
    setGDeveloperToken('');
    setGCustomerId('');
    setGLoginCustomerId('');
    setMAppId('');
    setMAppSecret('');
    setMSystemToken('');
    setMAdAccountId('');
    setMConversionActionType('');

    if (editing) {
      setPlatform(editing.platform);
      setLabel(editing.label);
      setMode(editing.mode);
    } else {
      setPlatform('GOOGLE');
      setLabel('');
      setMode('DEMO');
    }
  }, [open, editing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setErrorMsg('Connection label is required.');
      return;
    }
    setErrorMsg(null);

    let credentials: Record<string, unknown> | undefined;
    if (includeCredentials) {
      if (platform === 'GOOGLE') {
        const parsed = GoogleCredentialsInputSchema.safeParse({
          clientId: gClientId.trim(),
          clientSecret: gClientSecret.trim(),
          refreshToken: gRefreshToken.trim(),
          ...(gDeveloperToken.trim() ? { developerToken: gDeveloperToken.trim() } : {}),
          customerId: gCustomerId.trim(),
          ...(gLoginCustomerId.trim() ? { loginCustomerId: gLoginCustomerId.trim() } : {}),
        });
        if (!parsed.success) {
          setErrorMsg(parsed.error.issues[0]?.message ?? 'Complete all required Google fields.');
          return;
        }
        credentials = parsed.data;
      } else {
        const parsed = MetaCredentialsInputSchema.safeParse({
          appId: mAppId.trim(),
          appSecret: mAppSecret.trim(),
          systemUserToken: mSystemToken.trim(),
          adAccountId: mAdAccountId.trim(),
          ...(mConversionActionType.trim()
            ? { conversionActionType: mConversionActionType.trim() }
            : {}),
        });
        if (!parsed.success) {
          setErrorMsg(parsed.error.issues[0]?.message ?? 'Complete all required Meta fields.');
          return;
        }
        credentials = parsed.data;
      }
    }

    try {
      if (editing) {
        await updateMutation.mutateAsync({
          connectionId: editing.id,
          body: {
            label: label.trim(),
            mode,
            ...(credentials ? { credentials } : {}),
          },
        });
        toast.success('Connection updated.');
      } else {
        await createMutation.mutateAsync({
          platform,
          label: label.trim(),
          mode,
          ...(credentials ? { credentials } : {}),
        });
        toast.success('Connection created.');
      }
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(isApiError(err) ? `${err.message} (${err.code})` : 'Failed to save connection.');
    }
  };

  const pending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Connection' : 'Add Platform Connection'}</DialogTitle>
          <DialogDescription>
            Credentials are encrypted at rest (AES-256-GCM) and never returned by the API.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Platform</Label>
              <Select
                value={platform}
                disabled={Boolean(editing)}
                onValueChange={(v) => setPlatform(v as Platform)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GOOGLE">Google Ads</SelectItem>
                  <SelectItem value="META">Meta Ads</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Mode</Label>
              <Select
                value={mode}
                onValueChange={(v) => {
                  const next = v as DbMode;
                  setMode(next);
                  if (!editing && next !== 'DEMO') {
                    setIncludeCredentials(true);
                  }
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DEMO">DEMO</SelectItem>
                  <SelectItem value="SANDBOX">SANDBOX</SelectItem>
                  <SelectItem value="LIVE">LIVE</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="conn-label">Label</Label>
            <Input
              id="conn-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Global Brand Primary Account"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={includeCredentials}
              onChange={(e) => setIncludeCredentials(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-primary"
            />
            <span>{editing ? 'Rotate / replace stored credentials' : 'Supply OAuth / API credentials now'}</span>
          </label>

          {includeCredentials && platform === 'GOOGLE' && (
            <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="g-cid">Client ID</Label>
                <Input id="g-cid" value={gClientId} onChange={(e) => setGClientId(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="g-csec">Client Secret</Label>
                <Input
                  id="g-csec"
                  type="password"
                  value={gClientSecret}
                  onChange={(e) => setGClientSecret(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="g-rtok">Refresh Token</Label>
                <Input
                  id="g-rtok"
                  type="password"
                  value={gRefreshToken}
                  onChange={(e) => setGRefreshToken(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="g-dtok">Developer Token (Optional)</Label>
                <Input
                  id="g-dtok"
                  type="password"
                  value={gDeveloperToken}
                  onChange={(e) => setGDeveloperToken(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="g-cust">Customer ID</Label>
                <Input
                  id="g-cust"
                  value={gCustomerId}
                  onChange={(e) => setGCustomerId(e.target.value)}
                  placeholder="1234567890"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="g-lcust">Login Customer ID (optional MCC)</Label>
                <Input
                  id="g-lcust"
                  value={gLoginCustomerId}
                  onChange={(e) => setGLoginCustomerId(e.target.value)}
                />
              </div>
            </div>
          )}

          {includeCredentials && platform === 'META' && (
            <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="m-appid">App ID</Label>
                <Input id="m-appid" value={mAppId} onChange={(e) => setMAppId(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="m-appsec">App Secret</Label>
                <Input
                  id="m-appsec"
                  type="password"
                  value={mAppSecret}
                  onChange={(e) => setMAppSecret(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="m-tok">System User Token</Label>
                <Input
                  id="m-tok"
                  type="password"
                  value={mSystemToken}
                  onChange={(e) => setMSystemToken(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="m-acc">Ad Account ID (act_...)</Label>
                <Input
                  id="m-acc"
                  value={mAdAccountId}
                  onChange={(e) => setMAdAccountId(e.target.value)}
                  placeholder="act_1234567890"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="m-conv">Conversion Action Type (optional)</Label>
                <Input
                  id="m-conv"
                  value={mConversionActionType}
                  onChange={(e) => setMConversionActionType(e.target.value)}
                  placeholder="offsite_conversion.fb_pixel_purchase (or lead, complete_registration)"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save Connection'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
