import {
  decimalStringToMicros,
  microsToDecimalString,
  type ExchangeRateItem,
  type ProductDto,
} from '@adpilot/shared';
import { Pencil, Plus } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import {
  DataTable,
  ErrorState,
  MoneyCell,
  SectionCard,
  type DataTableColumn,
} from '@/shared/patterns';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@/shared/ui';
import { fmtDateTime } from '@/shared/utils/format';
import {
  useExchangeRatesList,
  useProductsList,
  useUpsertExchangeRateMutation,
  useUpsertProductsCogsMutation,
} from './queries';

export function UnitEconomicsSettingsTab(): React.ReactElement {
  const fxQuery = useExchangeRatesList();
  const productsQuery = useProductsList();
  const upsertFx = useUpsertExchangeRateMutation();
  const upsertProducts = useUpsertProductsCogsMutation();

  const [fromCurrency, setFromCurrency] = useState('USD');
  const [toCurrency, setToCurrency] = useState('BDT');
  const [rateDecimal, setRateDecimal] = useState('120.00');

  const [skuDialogOpen, setSkuDialogOpen] = useState(false);
  const [skuInput, setSkuInput] = useState('');
  const [skuName, setSkuName] = useState('');
  const [skuCurrency, setSkuCurrency] = useState('USD');
  const [skuPrice, setSkuPrice] = useState('');
  const [skuCogs, setSkuCogs] = useState('');
  const [skuActive, setSkuActive] = useState(true);

  const openEditSku = useCallback(
    (product?: ProductDto) => {
      if (product) {
        setSkuInput(product.sku);
        setSkuName(product.name);
        setSkuCurrency(product.currency);
        setSkuPrice(microsToDecimalString(product.priceMicros, 2));
        setSkuCogs(microsToDecimalString(product.unitCogsMicros, 2));
        setSkuActive(product.isActive);
      } else {
        setSkuInput('');
        setSkuName('');
        setSkuCurrency(fxQuery.data?.workspaceCurrency ?? 'USD');
        setSkuPrice('100.00');
        setSkuCogs('60.00');
        setSkuActive(true);
      }
      setSkuDialogOpen(true);
    },
    [fxQuery.data?.workspaceCurrency],
  );

  const handleSaveFx = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const rateMicros = decimalStringToMicros(rateDecimal.trim());
      if (rateMicros <= 0n) {
        toast.error('Exchange rate must be greater than zero.');
        return;
      }
      await upsertFx.mutateAsync({
        fromCurrency: fromCurrency.trim().toUpperCase(),
        toCurrency: toCurrency.trim().toUpperCase(),
        rateMicros: rateMicros.toString(),
      });
      toast.success(
        `Saved FX rate ${fromCurrency.toUpperCase()} -> ${toCurrency.toUpperCase()} = ${microsToDecimalString(rateMicros, 4)}.`,
      );
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Invalid FX rate value.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const priceMicros = decimalStringToMicros(skuPrice.trim());
      const unitCogsMicros = decimalStringToMicros(skuCogs.trim());
      if (priceMicros < 0n || unitCogsMicros < 0n) {
        toast.error('Price and unit COGS must be non-negative.');
        return;
      }
      await upsertProducts.mutateAsync({
        products: [
          {
            sku: skuInput.trim(),
            name: skuName.trim(),
            currency: skuCurrency.trim().toUpperCase(),
            priceMicros: priceMicros.toString(),
            unitCogsMicros: unitCogsMicros.toString(),
            isActive: skuActive,
          },
        ],
      });
      toast.success(`Saved SKU ${skuInput.trim().toUpperCase()} COGS.`);
      setSkuDialogOpen(false);
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Invalid SKU COGS values.');
    }
  };

  const fxColumns = useMemo<DataTableColumn<ExchangeRateItem>[]>(
    () => [
      {
        id: 'pair',
        header: 'Currency Pair',
        cell: ({ row }) => (
          <span className="font-mono font-medium">
            1 {row.original.fromCurrency} → {row.original.toCurrency}
          </span>
        ),
      },
      {
        id: 'rate',
        header: 'Exchange Rate',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {microsToDecimalString(row.original.rateMicros, 4)}
          </span>
        ),
      },
      {
        id: 'updatedAt',
        header: 'Updated',
        align: 'right',
        cell: ({ row }) => fmtDateTime(row.original.updatedAt),
      },
    ],
    [],
  );

  const productColumns = useMemo<DataTableColumn<ProductDto>[]>(
    () => [
      {
        id: 'sku',
        header: 'SKU',
        cell: ({ row }) => <span className="font-mono font-medium">{row.original.sku}</span>,
      },
      { id: 'name', header: 'Product Name', accessorKey: 'name' },
      {
        id: 'priceMicros',
        header: 'Unit Price',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.priceMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'unitCogsMicros',
        header: 'Unit COGS',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.unitCogsMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'status',
        header: 'Active',
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? 'secondary' : 'outline'}>
            {row.original.isActive ? 'Active' : 'Archived'}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => openEditSku(row.original)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit COGS
          </Button>
        ),
      },
    ],
    [openEditSku],
  );

  return (
    <div className="space-y-6">
      <SectionCard
        title="Multi-Currency FX Exchange Rates"
        description="Normalizes multi-currency ad spend (e.g., BDT Meta accounts) and storefront revenue into the workspace reporting currency."
        actions={
          fxQuery.data && (
            <Badge variant="outline" className="font-mono text-[11px]">
              Workspace Currency: {fxQuery.data.workspaceCurrency}
            </Badge>
          )
        }
      >
        {fxQuery.isError ? (
          <ErrorState error={fxQuery.error} onRetry={() => void fxQuery.refetch()} />
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleSaveFx(e)}
              className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/20 p-3 text-xs"
            >
              <div className="space-y-1">
                <Label htmlFor="fx-from">From</Label>
                <Input
                  id="fx-from"
                  value={fromCurrency}
                  onChange={(e) => setFromCurrency(e.target.value)}
                  maxLength={3}
                  className="h-8 w-20 font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fx-to">To</Label>
                <Input
                  id="fx-to"
                  value={toCurrency}
                  onChange={(e) => setToCurrency(e.target.value)}
                  maxLength={3}
                  className="h-8 w-20 font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fx-rate">Rate (1 From = X To)</Label>
                <Input
                  id="fx-rate"
                  value={rateDecimal}
                  onChange={(e) => setRateDecimal(e.target.value)}
                  className="h-8 w-36 font-mono"
                  required
                />
              </div>
              <Button type="submit" size="sm" className="h-8" disabled={upsertFx.isPending}>
                {upsertFx.isPending ? 'Saving…' : 'Save FX Rate'}
              </Button>
            </form>

            <DataTable
              columns={fxColumns}
              data={fxQuery.data?.data ?? []}
              isLoading={fxQuery.isLoading && !fxQuery.data}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Product SKU Catalog & Unit COGS"
        description="Order ingestion automatically resolves Cost of Goods Sold by SKU; orders without matching SKUs fall back to DEFAULT_COGS_PCT."
        actions={
          <Button type="button" size="sm" onClick={() => openEditSku()}>
            <Plus className="h-3.5 w-3.5" />
            Add / Update SKU
          </Button>
        }
      >
        {productsQuery.isError ? (
          <ErrorState error={productsQuery.error} onRetry={() => void productsQuery.refetch()} />
        ) : (
          <DataTable
            columns={productColumns}
            data={productsQuery.data?.data ?? []}
            isLoading={productsQuery.isLoading && !productsQuery.data}
            emptyTitle="No SKUs in catalog"
            emptyDescription="Add SKUs with exact unit COGS for true Profit & POAS reporting."
          />
        )}
      </SectionCard>

      <Dialog open={skuDialogOpen} onOpenChange={setSkuDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Save Product SKU &amp; COGS</DialogTitle>
            <DialogDescription>
              Updates SKU unit cost of goods sold in BigInt micros (audited).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSaveProduct(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="sku-code">SKU Code</Label>
                <Input
                  id="sku-code"
                  value={skuInput}
                  onChange={(e) => setSkuInput(e.target.value)}
                  placeholder="GB-LAP-001"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sku-cur">Currency</Label>
                <Input
                  id="sku-cur"
                  value={skuCurrency}
                  onChange={(e) => setSkuCurrency(e.target.value)}
                  maxLength={3}
                  className="font-mono uppercase"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="sku-name">Product Name</Label>
              <Input
                id="sku-name"
                value={skuName}
                onChange={(e) => setSkuName(e.target.value)}
                placeholder="ASUS VivoBook 15 OLED"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="sku-price">Unit Price ({skuCurrency || 'USD'})</Label>
                <Input
                  id="sku-price"
                  value={skuPrice}
                  onChange={(e) => setSkuPrice(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sku-cogs">Unit COGS ({skuCurrency || 'USD'})</Label>
                <Input
                  id="sku-cogs"
                  value={skuCogs}
                  onChange={(e) => setSkuCogs(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 pt-1">
              <input
                type="checkbox"
                checked={skuActive}
                onChange={(e) => setSkuActive(e.target.checked)}
              />
              <span>SKU active in catalog</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setSkuDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={upsertProducts.isPending}>
                {upsertProducts.isPending ? 'Saving…' : 'Save SKU'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
