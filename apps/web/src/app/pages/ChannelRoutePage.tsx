import React from 'react';
import { useParams } from 'react-router-dom';
import { platformFromSlug } from '@/core/config/platforms';
import { ChannelWorkspaceView } from '@/features/channels';
import { NotFoundPage } from './NotFoundPage';

export function ChannelRoutePage(): React.ReactElement {
  const { platform = '' } = useParams<{ platform: string }>();
  const config = platformFromSlug(platform);
  if (!config) {
    return <NotFoundPage />;
  }
  return <ChannelWorkspaceView platform={config.id} />;
}

export default ChannelRoutePage;
