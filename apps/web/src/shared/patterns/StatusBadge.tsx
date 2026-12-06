import React from 'react';
import { Badge } from '@/shared/ui';

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'danger' | 'info';

const STATUS_VARIANT_MAP: Record<string, BadgeVariant> = {
  ACTIVE: 'success',
  HEALTHY: 'success',
  SUCCESS: 'success',
  APPROVED: 'success',
  ACTIVATED: 'success',
  ON_TRACK: 'success',
  HIGH: 'success',
  PAUSED: 'warning',
  PENDING: 'warning',
  PENDING_REVIEW: 'warning',
  PENDING_APPROVAL: 'warning',
  DEGRADED: 'warning',
  PARTIAL: 'warning',
  WARNING: 'warning',
  LEARNING: 'warning',
  LEARNING_LIMITED: 'warning',
  UNDER: 'info',
  INFO: 'info',
  DRAFT: 'secondary',
  VALIDATED: 'info',
  PUBLISHING: 'info',
  PUBLISHED: 'info',
  MEDIUM: 'info',
  RUNNING: 'info',
  DISAPPROVED: 'danger',
  FAILED: 'danger',
  EXPIRED: 'danger',
  CRITICAL: 'danger',
  REJECTED: 'danger',
  BLOCKED: 'danger',
  OVER: 'danger',
  LOW: 'danger',
  REMOVED: 'outline',
  ARCHIVED: 'outline',
};

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}): React.ReactElement {
  const variant = STATUS_VARIANT_MAP[status.toUpperCase()] ?? 'secondary';
  const display = label ?? status.replace(/_/g, ' ');
  return <Badge variant={variant}>{display}</Badge>;
}
