import React from 'react';
import { useParams } from 'react-router-dom';
import { BuilderWizardView } from '@/features/builder';

export function BuilderWizardRoutePage(): React.ReactElement {
  const { id } = useParams<{ id?: string }>();
  return <BuilderWizardView draftId={id} />;
}

export default BuilderWizardRoutePage;
