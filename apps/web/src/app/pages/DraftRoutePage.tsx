import React from 'react';
import { useParams } from 'react-router-dom';
import { DraftDetailView } from '@/features/approvals';
import { NotFoundPage } from './NotFoundPage';

export function DraftRoutePage(): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  if (!id) {
    return <NotFoundPage />;
  }
  return <DraftDetailView draftId={id} />;
}

export default DraftRoutePage;
