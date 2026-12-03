import React from 'react';
import { useSystemHealth } from '@/core/api';
import { Badge } from '@/shared/ui';

export function ModeBadge(): React.ReactElement {
  const { data, isLoading } = useSystemHealth();

  if (isLoading) {
    return <Badge variant="secondary">MODE: …</Badge>;
  }

  const mode = data?.mode ?? 'demo';

  if (mode === 'live') {
    return <Badge variant="danger">LIVE</Badge>;
  }
  if (mode === 'sandbox') {
    return <Badge variant="warning">SANDBOX</Badge>;
  }
  return <Badge variant="info">DEMO</Badge>;
}
