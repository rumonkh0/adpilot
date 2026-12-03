import React from 'react';
import { Input, Label } from '@/shared/ui';

export function TypeToConfirmInput({
  expectedText,
  value,
  onChange,
  label,
}: {
  expectedText: string;
  value: string;
  onChange: (next: string) => void;
  label?: string;
}): React.ReactElement {
  const matches = value.trim() === expectedText.trim();

  return (
    <div className="space-y-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
      <Label htmlFor="type-to-confirm" className="text-xs text-foreground">
        {label ?? 'Type the exact name below to confirm activation:'}
      </Label>
      <div className="rounded bg-background/80 px-2 py-1 font-mono text-xs font-semibold text-foreground select-all">
        {expectedText}
      </div>
      <Input
        id="type-to-confirm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={expectedText}
        autoComplete="off"
        className="h-8 text-xs"
      />
      {value.length > 0 && !matches && (
        <p className="text-[11px] text-amber-500">Text does not match yet.</p>
      )}
    </div>
  );
}
