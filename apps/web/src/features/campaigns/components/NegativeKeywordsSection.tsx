import { Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { EmptyState, SectionCard } from '@/shared/patterns';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { ConfirmWriteDialog } from '@/shared/writes';
import type { CampaignDetailNegativeKeyword } from '../model';
import {
  useAddNegativeKeywordsMutation,
  useRemoveNegativeKeywordMutation,
} from '../queries';

type MatchType = 'EXACT' | 'PHRASE' | 'BROAD';

export function NegativeKeywordsSection({
  campaignId,
  negativeKeywords,
}: {
  campaignId: string;
  negativeKeywords: CampaignDetailNegativeKeyword[];
}): React.ReactElement {
  const addMutation = useAddNegativeKeywordsMutation(campaignId);
  const removeMutation = useRemoveNegativeKeywordMutation(campaignId);

  const [addOpen, setAddOpen] = useState(false);
  const [keywordText, setKeywordText] = useState('');
  const [matchType, setMatchType] = useState<MatchType>('PHRASE');
  const [removing, setRemoving] = useState<CampaignDetailNegativeKeyword | null>(null);

  const terms = keywordText
    .split(/[\n,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <SectionCard
      title="Negative Keywords"
      description="Campaign-level exclusions preventing wasted search spend"
      actions={
        <Button type="button" size="sm" variant="outline" onClick={() => setAddOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Add Negative
        </Button>
      }
    >
      {negativeKeywords.length === 0 ? (
        <EmptyState
          title="No negative keywords"
          description="No campaign-level negative keywords are currently attached."
          action={{ label: 'Add Negative Keyword', onClick: () => setAddOpen(true) }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {negativeKeywords.map((neg) => (
            <div
              key={neg.id}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs"
            >
              <span className="font-medium text-foreground">{neg.text}</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {neg.matchType}
              </span>
              <button
                type="button"
                aria-label={`Remove negative keyword ${neg.text}`}
                onClick={() => setRemoving(neg)}
                className="text-muted-foreground hover:text-rose-500"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmWriteDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Negative Keywords"
        description="Enter one or more comma- or newline-separated negative keywords."
        requireReason={false}
        submitDisabled={terms.length === 0}
        diffRows={
          terms.length > 0
            ? [
                {
                  label: `Add ${terms.length} (${matchType})`,
                  before: `${negativeKeywords.length} existing`,
                  after: `${negativeKeywords.length + terms.length} total`,
                },
              ]
            : undefined
        }
        confirmLabel={`Add ${terms.length || ''} Negative${terms.length === 1 ? '' : 's'}`}
        successToastMessage={`Added ${terms.length} negative keyword(s).`}
        onConfirm={async () => {
          await addMutation.mutateAsync({
            campaignId,
            body: {
              keywords: terms.map((text) => ({ text, matchType })),
              source: 'manual',
            },
          });
          setKeywordText('');
        }}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="neg-kw-input">Keywords (comma or newline separated)</Label>
            <Input
              id="neg-kw-input"
              value={keywordText}
              onChange={(e) => setKeywordText(e.target.value)}
              placeholder="free, cheap, jobs"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Match Type</Label>
            <Select value={matchType} onValueChange={(v) => setMatchType(v as MatchType)}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EXACT">EXACT</SelectItem>
                <SelectItem value="PHRASE">PHRASE</SelectItem>
                <SelectItem value="BROAD">BROAD</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </ConfirmWriteDialog>

      <ConfirmWriteDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove Negative Keyword"
        description="Removing this exclusion will allow ads to match queries containing this term again."
        requireReason={false}
        diffRows={
          removing
            ? [
                {
                  label: 'Exclusion',
                  before: `[${removing.matchType}] ${removing.text}`,
                  after: 'Removed',
                },
              ]
            : undefined
        }
        confirmLabel="Remove Negative"
        confirmVariant="destructive"
        successToastMessage="Negative keyword removed."
        onConfirm={async () => {
          if (!removing) return;
          await removeMutation.mutateAsync(removing.id);
          setRemoving(null);
        }}
      />
    </SectionCard>
  );
}
