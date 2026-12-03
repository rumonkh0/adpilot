import * as React from 'react';
import { cn } from '@/shared/utils/cn';

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>): React.ReactElement {
  return <div className={cn('animate-pulse rounded-md bg-muted/60', className)} {...props} />;
}
