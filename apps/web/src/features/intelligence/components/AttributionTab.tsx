import {
  AttributionModelSchema,
  type AttributionModel,
  type AttributionResponse,
} from '@adpilot/shared';
import { ChevronRight } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useGlobalFilters } from '@/core/workspace';
import { BreakdownBarChart, type BreakdownBarItem } from '@/shared/charts';
import {
  ChartCard,
  DataTable,
  EmptyState,
  ErrorState,
  MoneyCell,
  PlatformBadge,
  SectionCard,
  SignedMoneyCell,
  type DataTableColumn,
} from '@/shared/patterns';
import { Badge, Skeleton } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import {
  fmtDecimal,
  fmtInt,
  fmtMoney,
  fmtMoneyCompact,
  fmtRoas,
  microsToChartNumber,
} from '@/shared/utils/format';
import { useAttribution } from '../queries';

type AttributionChannelRow = AttributionResponse['channels'][number];

const MODEL_META: Record<
  AttributionModel,
  { label: string; description: string }
> = {
  LINEAR: {
    label: 'Linear',
    description: 'Splits credit equally across every touchpoint on the path.',
  },
  FIRST_TOUCH: {
    label: 'First Touch',
    description: 'Credits 100% of orders and revenue to the discovery channel.',
  },
  LAST_TOUCH: {
    label: 'Last Touch',
    description: 'Credits 100% of orders and revenue to the final closing touchpoint.',
  },
  TIME_DECAY: {
    label: 'Time Decay',
    description: 'Weights touchpoints closer to conversion exponentially higher.',
  },
};

const MODELS = AttributionModelSchema.options;

export function AttributionTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const [model, setModel] = useState<AttributionModel>('LINEAR');

  const query = useAttribution(filters, model);
  const data = query.data;
  const currency = data?.currency ?? 'USD';

  const chartItems = useMemo<BreakdownBarItem[]>(
    () =>
      (data?.channels ?? []).map((ch) => ({
        label: ch.channel,
        value: microsToChartNumber(ch.attributedRevenueMicros),
        formattedValue: fmtMoneyCompact(ch.attributedRevenueMicros, currency),
        secondaryText: `${fmtDecimal(ch.attributedOrders.toFixed(2), 2)} orders · ROAS ${fmtRoas(ch.roas)} · POAS ${fmtRoas(ch.poas)}`,
      })),
    [data, currency],
  );

  const channelColumns = useMemo<DataTableColumn<AttributionChannelRow>[]>(
    () => [
      {
        id: 'channel',
        header: 'Channel',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            {row.original.platform && <PlatformBadge platform={row.original.platform} />}
            <span className="font-medium text-foreground">{row.original.channel}</span>
          </div>
        ),
      },
      {
        id: 'attributedOrders',
        header: 'Attributed Orders',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {fmtDecimal(row.original.attributedOrders.toFixed(2), 2)}
          </span>
        ),
      },
      {
        id: 'attributedRevenueMicros',
        header: 'Attributed Revenue',
        align: 'right',
        cell: ({ row }) => (
          <MoneyCell
            micros={row.original.attributedRevenueMicros}
            currency={currency}
          />
        ),
      },
      {
        id: 'grossProfitMicros',
        header: 'Attributed Gross Profit',
        align: 'right',
        cell: ({ row }) => (
          <SignedMoneyCell
            micros={row.original.grossProfitMicros}
            currency={currency}
          />
        ),
      },
      {
        id: 'roas',
        header: 'Attributed ROAS',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-primary">
            {fmtRoas(row.original.roas)}
          </span>
        ),
      },
      {
        id: 'poas',
        header: 'Attributed POAS',
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-emerald-400">
            {fmtRoas(row.original.poas)}
          </span>
        ),
      },
      {
        id: 'breakEvenRoas',
        header: 'Break-Even ROAS',
        align: 'right',
        cell: ({ row }) => {
          const be = row.original.breakEvenRoas ?? null;
          const roas = row.original.roas;
          const below = be !== null && roas !== null && roas < be;
          return (
            <span
              className={
                below
                  ? 'font-mono font-semibold tabular-nums text-rose-500'
                  : 'font-mono tabular-nums text-muted-foreground'
              }
            >
              {fmtRoas(be)}
            </span>
          );
        },
      },
    ],
    [currency],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/60 p-3">
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-foreground">Attribution Model</div>
          <div className="text-[11px] text-muted-foreground">
            {MODEL_META[model].description}
          </div>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-md border border-input bg-background p-0.5"
          role="group"
          aria-label="Attribution model"
        >
          {MODELS.map((m) => {
            const active = model === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setModel(m)}
                className={cn(
                  'rounded px-3 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {MODEL_META[m].label}
              </button>
            );
          })}
        </div>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <ChartCard
            title="Attributed Revenue by Channel"
            description={`Multi-touch revenue credit using the ${MODEL_META[model].label} model (${currency}).`}
            isLoading={query.isLoading && !data}
            isEmpty={(data?.channels ?? []).length === 0}
            emptyTitle="No attribution journeys found"
            emptyDescription="Multi-touch conversion orders in the selected window will populate this breakdown."
          >
            <BreakdownBarChart items={chartItems} color="#10b981" />
          </ChartCard>

          <SectionCard
            title="Channel Attribution & ROAS"
            description="Orders, credited revenue, and platform-level ROAS for each acquisition channel."
            actions={
              data && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {data.currency}
                </Badge>
              )
            }
          >
            <DataTable
              columns={channelColumns}
              data={data?.channels ?? []}
              isLoading={query.isLoading}
              emptyTitle="No attributed channels"
              emptyDescription="No touchpoint-backed orders recorded for the selected date range."
            />
          </SectionCard>

          <SectionCard
            title="Top Conversion Paths"
            description="Most frequent multi-touch customer journeys leading to conversion."
          >
            {query.isLoading && !data ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (data?.topPaths ?? []).length === 0 ? (
              <EmptyState
                title="No conversion paths recorded"
                description="First-party order touchpoints are required to assemble conversion paths."
              />
            ) : (
              <div className="space-y-2">
                {(data?.topPaths ?? []).map((entry, idx) => (
                  <div
                    key={`${entry.path.join('>')}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/20 px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 font-mono text-[11px] text-muted-foreground">
                        #{idx + 1}
                      </span>
                      {entry.path.map((step, stepIdx) => (
                        <React.Fragment key={`${step}-${stepIdx}`}>
                          <Badge variant="secondary" className="font-normal">
                            {step}
                          </Badge>
                          {stepIdx < entry.path.length - 1 && (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <Badge variant="outline">
                        {fmtInt(entry.orders)} order{entry.orders === 1 ? '' : 's'}
                      </Badge>
                      <span className="font-mono font-semibold text-foreground">
                        {fmtMoney(entry.revenueMicros, currency)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
