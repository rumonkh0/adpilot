import { decimalStringToMicros } from '@adpilot/shared';
import React from 'react';
import { Input } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';

const MONEY_INPUT_REGEX = /^\d+(?:\.\d{1,6})?$/;

export function tryDecimalToMicrosString(decimalStr: string): string | null {
  const trimmed = decimalStr.trim();
  if (!trimmed || !MONEY_INPUT_REGEX.test(trimmed)) {
    return null;
  }
  try {
    const micros = decimalStringToMicros(trimmed);
    if (micros < 0n) {
      return null;
    }
    return micros.toString();
  } catch {
    return null;
  }
}

export function MoneyInput({
  id,
  currency,
  value,
  onChange,
  placeholder = '0.00',
  disabled = false,
  error,
  className,
}: {
  id?: string;
  currency: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
}): React.ReactElement {
  return (
    <div className={cn('space-y-1', className)}>
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 font-mono text-xs font-semibold text-muted-foreground">
          {currency}
        </span>
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className={cn(
            'pl-12 font-mono tabular-nums',
            error && 'border-rose-500 focus-visible:ring-rose-500',
          )}
        />
      </div>
      {error && <p className="text-xs text-rose-500">{error}</p>}
    </div>
  );
}
