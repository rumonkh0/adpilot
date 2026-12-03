import type { RecommendationCategory, RecommendationPriority } from '@adpilot/shared';
import { ArrowRight, Sparkles } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { isApiError } from '@/core/api';
import { useGlobalFilters } from '@/core/workspace';
import { EmptyState, ErrorState, PlatformBadge, StatusBadge } from '@/shared/patterns';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/shared/ui';
import { ProposalPayloadSummary } from '../proposal-registry';
import { useCreateDraftFromRecommendationMutation, useRecommendations } from '../queries';

export function RecommendationsTab(): React.ReactElement {
  const { filters } = useGlobalFilters();
  const navigate = useNavigate();

  const [categoryFilter, setCategoryFilter] = useState<RecommendationCategory | 'ALL'>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<RecommendationPriority | 'ALL'>('ALL');
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const query = useRecommendations(
    filters,
    categoryFilter === 'ALL' ? undefined : categoryFilter,
  );
  const createDraftMutation = useCreateDraftFromRecommendationMutation();

  const items = useMemo(() => {
    const all = query.data?.data ?? [];
    if (priorityFilter === 'ALL') return all;
    return all.filter((r) => r.priority === priorityFilter);
  }, [query.data, priorityFilter]);

  const handleCreateDraft = async (recId: string) => {
    setConvertingId(recId);
    try {
      const res = await createDraftMutation.mutateAsync({
        recommendationId: recId,
        filters,
        category: categoryFilter === 'ALL' ? undefined : categoryFilter,
      });
      toast.success('Guarded draft created from recommendation.');
      navigate(`/approvals/drafts/${res.draft.id}`);
    } catch (err) {
      toast.error(
        isApiError(err) ? `${err.message} (${err.code})` : 'Failed to create draft.',
      );
    } finally {
      setConvertingId(null);
    }
  };

  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Sparkles className="h-4 w-4 text-primary" />
          <span>
            Engine:{' '}
            <strong className="font-mono text-foreground">
              {query.data?.engine ?? 'DETERMINISTIC_RULES_V1'}
            </strong>{' '}
            · Proposals enter the standard guarded draft pipeline
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={categoryFilter}
            onValueChange={(v) => setCategoryFilter(v as RecommendationCategory | 'ALL')}
          >
            <SelectTrigger className="h-8 w-[195px] text-xs">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All categories</SelectItem>
              <SelectItem value="BUDGET_REALLOCATION">Budget Reallocation</SelectItem>
              <SelectItem value="NEGATIVE_KEYWORD_WASTE">Negative Keyword Waste</SelectItem>
              <SelectItem value="CREATIVE_FATIGUE_PAUSE">Creative Fatigue</SelectItem>
              <SelectItem value="SEO_CANNIBALIZATION">SEO Cannibalization</SelectItem>
              <SelectItem value="FUNNEL_DROP_OFF">Funnel Drop-Off</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={priorityFilter}
            onValueChange={(v) => setPriorityFilter(v as RecommendationPriority | 'ALL')}
          >
            <SelectTrigger className="h-8 w-[135px] text-xs">
              <SelectValue placeholder="All priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All priorities</SelectItem>
              <SelectItem value="HIGH">High</SelectItem>
              <SelectItem value="MEDIUM">Medium</SelectItem>
              <SelectItem value="LOW">Low</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {query.isLoading && !query.data ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-36 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No active recommendations"
          description="No optimization opportunities matched the selected filters and date window."
        />
      ) : (
        <div className="space-y-4">
          {items.map((rec) => {
            const isDraftable = Boolean(
              rec.suggestedDraftKind && rec.suggestedPayload && rec.accountId,
            );
            const isBusy = convertingId === rec.id;

            return (
              <Card key={rec.id}>
                <CardHeader className="flex flex-col justify-between gap-3 pb-3 sm:flex-row sm:items-start">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={rec.priority} label={`${rec.priority} PRIORITY`} />
                      <Badge variant="outline" className="text-[10px]">
                        {rec.category.replace(/_/g, ' ')}
                      </Badge>
                      {rec.platform && <PlatformBadge platform={rec.platform} />}
                    </div>
                    <CardTitle className="text-base">{rec.title}</CardTitle>
                    <CardDescription>{rec.rationale}</CardDescription>
                  </div>

                  {isDraftable ? (
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0"
                      disabled={convertingId !== null}
                      onClick={() => void handleCreateDraft(rec.id)}
                    >
                      {isBusy ? 'Creating Draft…' : 'Create Guarded Draft'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  ) : (
                    <Badge variant="secondary" className="shrink-0">
                      Advisory Only
                    </Badge>
                  )}
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-foreground">
                    <strong className="font-semibold">Expected Impact:</strong>{' '}
                    {rec.expectedImpact}
                  </div>

                  {rec.suggestedDraftKind && rec.suggestedPayload && (
                    <ProposalPayloadSummary
                      kind={rec.suggestedDraftKind}
                      payload={rec.suggestedPayload}
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
