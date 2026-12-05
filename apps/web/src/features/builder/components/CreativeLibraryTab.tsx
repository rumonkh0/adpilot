import { CreateCreativeRequestSchema, type CreateCreativeRequest } from '@adpilot/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { isApiError, useAdAccounts } from '@/core/api';
import { useGlobalFilters } from '@/core/workspace';
import { EmptyState, ErrorState, PlatformBadge } from '@/shared/patterns';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
  Skeleton,
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import { useCreateCreativeMutation, useCreativesLibrary } from '../queries';
import { MediaAssetPicker } from './MediaAssetPicker';

const CREATIVE_TYPES = [
  'RSA',
  'IMAGE',
  'VIDEO',
  'CAROUSEL',
  'RESPONSIVE_DISPLAY',
  'DYNAMIC_CATALOG',
] as const;

export function CreativeLibraryTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const { data: accounts = [] } = useAdAccounts();
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);

  const query = useCreativesLibrary({
    accountId: filters.accountId,
    platform: filters.platform,
    type: typeFilter === 'ALL' ? undefined : typeFilter,
  });
  const createMutation = useCreateCreativeMutation();

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateCreativeRequest>({
    resolver: zodResolver(CreateCreativeRequestSchema),
    defaultValues: {
      accountId: filters.accountId ?? accounts[0]?.id ?? '',
      type: 'IMAGE',
      name: '',
      headline: '',
      body: '',
      callToAction: 'SHOP_NOW',
      landingUrl: 'https://www.globalbrand.com.bd/',
      mediaUrl: null,
    },
  });

  const selectedAccountId = watch('accountId');
  const selectedType = watch('type');
  const mediaUrlValue = watch('mediaUrl') ?? '';

  const openModal = () => {
    reset({
      accountId: filters.accountId ?? accounts[0]?.id ?? '',
      type: 'IMAGE',
      name: '',
      headline: '',
      body: '',
      callToAction: 'SHOP_NOW',
      landingUrl: 'https://www.globalbrand.com.bd/',
      mediaUrl: null,
    });
    setDialogOpen(true);
  };

  const onSubmit = async (values: CreateCreativeRequest) => {
    try {
      await createMutation.mutateAsync({
        ...values,
        headline: values.headline || null,
        body: values.body || null,
        callToAction: values.callToAction || null,
        landingUrl: values.landingUrl || null,
        mediaUrl: values.mediaUrl || null,
      });
      toast.success('Creative saved to library.');
      setDialogOpen(false);
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Failed to create creative.');
    }
  };

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-8 w-[185px] text-xs">
            <SelectValue placeholder="All creative types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All creative types</SelectItem>
            {CREATIVE_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button type="button" size="sm" onClick={openModal} disabled={accounts.length === 0}>
          <Plus className="h-3.5 w-3.5" />
          New Creative
        </Button>
      </div>

      {query.isLoading && items.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-44 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No creatives in library"
          description="Create reusable ad copy, headlines, and landing URLs for your campaigns."
          action={{ label: 'New Creative', onClick: openModal }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((creative) => (
            <Card key={creative.id}>
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <PlatformBadge platform={creative.platform} />
                  <Badge variant="secondary" className="text-[10px]">
                    {creative.type}
                  </Badge>
                </div>
                <CardTitle className="line-clamp-1">{creative.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {creative.headline && (
                  <div className="font-medium text-foreground">{creative.headline}</div>
                )}
                {creative.body && (
                  <p className="line-clamp-2 text-muted-foreground">{creative.body}</p>
                )}
                <div className="flex items-center justify-between pt-2 text-[11px] text-muted-foreground">
                  <span>{creative.callToAction ?? '—'}</span>
                  <span>{fmtDateTime(creative.createdAt)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {query.hasNextPage && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Creative Asset</DialogTitle>
            <DialogDescription>
              Stores a reusable ad creative in your AdPilot creative library.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Account</Label>
                <Select
                  value={selectedAccountId}
                  onValueChange={(v) => setValue('accountId', v)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name} ({acc.platform})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.accountId && (
                  <p className="text-xs text-rose-500">{errors.accountId.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Creative Type</Label>
                <Select
                  value={selectedType}
                  onValueChange={(v) =>
                    setValue('type', v as CreateCreativeRequest['type'])
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CREATIVE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cr-name">Name</Label>
              <Input id="cr-name" placeholder="Winter Hero Banner v1" {...register('name')} />
              {errors.name && <p className="text-xs text-rose-500">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cr-headline">Headline</Label>
              <Input
                id="cr-headline"
                placeholder="Shop Official Tech Deals"
                {...register('headline')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cr-body">Primary Text / Body</Label>
              <Input
                id="cr-body"
                placeholder="Discover seasonal discounts with official warranty."
                {...register('body')}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cr-cta">Call to Action</Label>
                <Input id="cr-cta" placeholder="SHOP_NOW" {...register('callToAction')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cr-url">Landing URL</Label>
                <Input
                  id="cr-url"
                  placeholder="https://www.globalbrand.com.bd/"
                  {...register('landingUrl')}
                />
                {errors.landingUrl && (
                  <p className="text-xs text-rose-500">{errors.landingUrl.message}</p>
                )}
              </div>
            </div>

            {selectedAccountId && (
              <MediaAssetPicker
                accountId={selectedAccountId}
                kind={selectedType === 'VIDEO' ? 'VIDEO' : 'IMAGE'}
                preferUrl
                label="Upload or Pick Media Asset (Optional)"
                selectedRefs={mediaUrlValue ? [mediaUrlValue] : []}
                onSelectRef={(ref, item) => {
                  const urlCandidate = item?.url ?? ref;
                  if (urlCandidate.startsWith('http://') || urlCandidate.startsWith('https://')) {
                    setValue('mediaUrl', urlCandidate, { shouldValidate: true });
                  } else {
                    toast.info(
                      `Asset uploaded (${ref}). Platform hashes attach directly inside Campaign Builder.`,
                    );
                  }
                }}
              />
            )}

            <div className="space-y-1.5">
              <Label htmlFor="cr-media-url">Media URL (Optional https:// URL)</Label>
              <Input
                id="cr-media-url"
                placeholder="https://cdn.globalbrand.com.bd/hero.jpg"
                value={mediaUrlValue}
                onChange={(e) =>
                  setValue('mediaUrl', e.target.value.trim() ? e.target.value : null, {
                    shouldValidate: true,
                  })
                }
              />
              {errors.mediaUrl && (
                <p className="text-xs text-rose-500">{errors.mediaUrl.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSubmitting}>
                {isSubmitting ? 'Saving…' : 'Save Creative'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
