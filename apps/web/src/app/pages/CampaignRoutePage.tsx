import React from 'react';
import { useParams } from 'react-router-dom';
import { CampaignDetailView } from '@/features/campaigns';
import { NotFoundPage } from './NotFoundPage';

export function CampaignRoutePage(): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  if (!id) {
    return <NotFoundPage />;
  }
  return <CampaignDetailView campaignId={id} />;
}

export default CampaignRoutePage;
