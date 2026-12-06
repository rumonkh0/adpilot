import React from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { BuilderWizardView } from '@/features/builder';

export function BuilderWizardRoutePage(): React.ReactElement {
  const { id } = useParams<{ id?: string }>();
  const [params] = useSearchParams();
  const copyFrom = id ? undefined : params.get('copyFrom') || undefined;
  return <BuilderWizardView key={id ?? copyFrom ?? 'new'} draftId={id} copyFrom={copyFrom} />;
}

export default BuilderWizardRoutePage;
