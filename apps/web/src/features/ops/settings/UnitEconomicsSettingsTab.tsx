import {
  decimalStringToMicros,
  microsToDecimalString,
  type BudgetPlanItem,
  type ExchangeRateItem,
  type Platform,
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
  PlatformBadge,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { fmtDateTime, fmtInt, fmtPctDirect } from '@/shared/utils/format';
import {
  useBudgetsList,
  useExchangeRatesList,
  useProductsList,
  useUpsertBudgetMutation,
  useUpsertExchangeRateMutation,
  useUpsertProductsCogsMutation,
} from './queries';

export function UnitEconomicsSettingsTab(): React.ReactElement {
  const fxQuery = useExchangeRatesList();
  const productsQuery = useProductsList();
  const budgetsQuery = useBudgetsList();
  const upsertFx = useUpsertExchangeRateMutation();
  const upsertProducts = useUpsertProductsCogsMutation();
  const upsertBudget = useUpsertBudgetMutation();

  const [budgetMonth, setBudgetMonth] = useState('2026-11');
  const [budgetScope, setBudgetScope] = useState<'WORKSPACE' | Platform>('WORKSPACE');
  const [budgetCurrency, setBudgetCurrency] = useState('USD');
  const [monthlyBudgetDecimal, setMonthlyBudgetDecimal] = useState('40000.00');
  const [vatPctInput, setVatPctInput] = useState('15');
  const [targetMarginInput, setTargetMarginInput] = useState('30');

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

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const monthlyBudgetMicros = decimalStringToMicros(monthlyBudgetDecimal.trim());
      if (monthlyBudgetMicros <= 0n) {
        toast.error('Monthly budget must be greater than zero.');
        return;
      }
      const vatTaxPct = Number.parseFloat(vatPctInput);
      const targetMarginPct = targetMarginInput.trim()
        ? Number.parseFloat(targetMarginInput)
        : null;
      await upsertBudget.mutateAsync({
        yearMonth: budgetMonth.trim(),
        platform: budgetScope === 'WORKSPACE' ? null : budgetScope,
        currency: budgetCurrency.trim().toUpperCase(),
        monthlyBudgetMicros: monthlyBudgetMicros.toString(),
        vatTaxPct: Number.isFinite(vatTaxPct) ? vatTaxPct : 0,
        targetMarginPct: targetMarginPct !== null && Number.isFinite(targetMarginPct) ? targetMarginPct : null,
        defaultShippingCostMicros: '0',
        paymentGatewayFeePct: 0,
      });
      toast.success(`Saved ${budgetScope} budget & VAT plan for ${budgetMonth}.`);
    } catch (err) {
      toast.error(isApiError(err) ? `${err.message} (${err.code})` : 'Unable to save budget plan.');
    }
  };

  const budgetColumns = useMemo<DataTableColumn<BudgetPlanItem>[]>(
    () => [
      {
        id: 'yearMonth',
        header: 'Month',
        cell: ({ row }) => <span className="font-mono font-medium">{row.original.yearMonth}</span>,
      },
      {
        id: 'scope',
        header: 'Scope',
        cell: ({ row }) =>
          row.original.platform ? (
            <PlatformBadge platform={row.original.platform} />
          ) : (
            <Badge variant="outline">Workspace</Badge>
          ),
      },
      {
        id: 'monthlyBudgetMicros',
        header: 'Monthly Budget',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell micros={row.original.monthlyBudgetMicros} currency={row.original.currency} />
        ),
      },
      {
        id: 'vatTaxPct',
        header: 'Billing VAT %',
        align: 'right',
        cell: ({ row }) => fmtPctDirect(row.original.vatTaxPct, 1),
      },
      {
        id: 'targetMarginPct',
        header: 'Target Margin %',
        align: 'right',
        cell: ({ row }) =>
          row.original.targetMarginPct !== null
            ? fmtPctDirect(row.original.targetMarginPct, 1)
            : '—',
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
        id: 'category',
        header: 'Category',
        cell: ({ row }) => row.original.category ?? '—',
      },
      {
        id: 'stockQuantity',
        header: 'Stock',
        align: 'right',
        cell: ({ row }) => (
          <Badge variant={row.original.stockQuantity <= 0 ? 'danger' : 'outline'}>
            {fmtInt(row.original.stockQuantity)}
          </Badge>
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
        title="Monthly Budget Plans & Billing VAT"
        description="Configure monthly spend targets and regional billing VAT % for Google Ads, Meta Ads, or entire workspace pacing forecasts."
      >
        {budgetsQuery.isError ? (
          <ErrorState error={budgetsQuery.error} onRetry={() => void budgetsQuery.refetch()} />
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleSaveBudget(e)}
              className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/20 p-3 text-xs"
            >
              <div className="space-y-1">
                <Label htmlFor="bgt-month">Month</Label>
                <Input
                  id="bgt-month"
                  type="month"
                  value={budgetMonth}
                  onChange={(e) => setBudgetMonth(e.target.value)}
                  className="h-8 w-[145px]"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Scope</Label>
                <Select
                  value={budgetScope}
                  onValueChange={(v) => setBudgetScope(v as 'WORKSPACE' | Platform)}
                >
                  <SelectTrigger className="h-8 w-[135px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WORKSPACE">Workspace</SelectItem>
                    <SelectItem value="GOOGLE">Google Ads</SelectItem>
                    <SelectItem value="META">Meta Ads</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="bgt-cur">Currency</Label>
                <Input
                  id="bgt-cur"
                  value={budgetCurrency}
                  onChange={(e) => setBudgetCurrency(e.target.value)}
                  maxLength={3}
                  className="h-8 w-20 font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bgt-amt">Monthly Budget</Label>
                <Input
                  id="bgt-amt"
                  value={monthlyBudgetDecimal}
                  onChange={(e) => setMonthlyBudgetDecimal(e.target.value)}
                  className="h-8 w-32 font-mono"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bgt-vat">VAT %</Label>
                <Input
                  id="bgt-vat"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={vatPctInput}
                  onChange={(e) => setVatPctInput(e.target.value)}
                  className="h-8 w-24 font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bgt-margin">Target Margin %</Label>
                <Input
                  id="bgt-margin"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetMarginInput}
                  onChange={(e) => setTargetMarginInput(e.target.value)}
                  className="h-8 w-28 font-mono"
                />
              </div>
              <Button type="submit" size="sm" className="h-8" disabled={upsertBudget.isPending}>
                {upsertBudget.isPending ? 'Saving…' : 'Save Budget Plan'}
              </Button>
            </form>

            <DataTable
              columns={budgetColumns}
              data={budgetsQuery.data?.data ?? []}
              isLoading={budgetsQuery.isLoading && !budgetsQuery.data}
              emptyTitle="No monthly budgets configured"
              emptyDescription="Forecasts fall back to active campaign daily budgets × days in month until configured."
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
