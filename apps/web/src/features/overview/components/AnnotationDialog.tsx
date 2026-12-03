import type { Platform } from '@adpilot/shared';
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
import { useCreateAnnotationMutation } from '../queries';

export function AnnotationDialog({
  open,
  onOpenChange,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate: string;
}): React.ReactElement {
  const createMutation = useCreateAnnotationMutation();
  const [date, setDate] = useState(defaultDate);
  const [text, setText] = useState('');
  const [platform, setPlatform] = useState<'ALL' | Platform>('ALL');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(defaultDate);
      setText('');
      setPlatform('ALL');
      setErrorMsg(null);
    }
  }, [open, defaultDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !text.trim()) return;
    setErrorMsg(null);
    try {
      await createMutation.mutateAsync({
        date,
        text: text.trim(),
        platform: platform === 'ALL' ? null : platform,
      });
      toast.success('Chart annotation added.');
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(isApiError(err) ? err.message : 'Failed to create annotation.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Chart Annotation</DialogTitle>
          <DialogDescription>
            Pin a campaign event, promotion launch, or tracking change onto trend charts.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="annotation-date">Date</Label>
            <Input
              id="annotation-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Platform Scope</Label>
            <Select
              value={platform}
              onValueChange={(v) => setPlatform(v as 'ALL' | Platform)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Platforms</SelectItem>
                <SelectItem value="GOOGLE">Google Ads</SelectItem>
                <SelectItem value="META">Meta Ads</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="annotation-text">Note (max 280 chars)</Label>
            <Input
              id="annotation-text"
              maxLength={280}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Eid sale campaign launched"
            />
          </div>

          {errorMsg && (
            <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={!date || !text.trim() || createMutation.isPending}
            >
              {createMutation.isPending ? 'Saving…' : 'Save Note'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
