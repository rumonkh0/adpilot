import { parseMicros } from '@adpilot/shared';
import React from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui';
import { cn } from '@/shared/utils/cn';
import {
  fmtMoney,
  fmtMoneyCompact,
  fmtSignedMoney,
  fmtSignedMoneyCompact,
} from '@/shared/utils/format';

export function MoneyCell({
  micros,
  currency,
  compact = false,
  className,
}: {
  micros: string | null | undefined;
  currency: string;
  compact?: boolean;
  className?: string;
}): React.ReactElement {
  if (!micros) {
    return <span className={cn('tabular-nums text-muted-foreground', className)}>—</span>;
  }

  const full = fmtMoney(micros, currency);
  const display = compact ? fmtMoneyCompact(micros, currency) : full;

  if (!compact || display === full) {
    return <span className={cn('tabular-nums', className)}>{display}</span>;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('cursor-default tabular-nums', className)}>{display}</span>
      </TooltipTrigger>
      <TooltipContent>{full}</TooltipContent>
    </Tooltip>
  );
}

export function SignedMoneyCell({
  micros,
  currency,
  compact = false,
  className,
}: {
  micros: string | null | undefined;
  currency: string;
  compact?: boolean;
  className?: string;
}): React.ReactElement {
  if (!micros) {
    return <span className={cn('tabular-nums text-muted-foreground', className)}>—</span>;
  }

  const parsed = parseMicros(micros);
  const full = fmtSignedMoney(micros, currency);
  const display = compact ? fmtSignedMoneyCompact(micros, currency) : full;
  const tone =
    parsed > 0n ? 'text-emerald-400' : parsed < 0n ? 'text-rose-400' : 'text-foreground';

  if (!compact || display === full) {
    return <span className={cn('tabular-nums font-medium', tone, className)}>{display}</span>;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('cursor-default tabular-nums font-medium', tone, className)}>
          {display}
        </span>
      </TooltipTrigger>
      <TooltipContent>{full}</TooltipContent>
    </Tooltip>
  );
}
