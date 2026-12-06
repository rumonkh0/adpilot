import type { AdPerformanceEntityParams } from '@adpilot/shared';
import React from 'react';
import { useParams } from 'react-router-dom';
import { AdPerformanceView } from '@/features/campaigns';
import { NotFoundPage } from './NotFoundPage';

export default function AdPerformanceRoutePage({
  type,
}: Pick<AdPerformanceEntityParams, 'type'>): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  return id ? <AdPerformanceView key={`${type}:${id}`} type={type} id={id} /> : <NotFoundPage />;
}
