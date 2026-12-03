import type { EntityStatus } from '@adpilot/shared';
import React from 'react';
import { ConfirmWriteDialog } from '@/shared/writes';
import {
  useActivateCampaignMutation,
  useUpdateAdGroupStatusMutation,
  useUpdateCampaignStatusMutation,
} from '../queries';

export function CampaignStatusDialog({
  open,
  onOpenChange,
  entityType = 'CAMPAIGN',
  entityId,
  entityName,
  currentStatus,
  targetStatus,
  campaignIdForInvalidation,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType?: 'CAMPAIGN' | 'AD_GROUP';
  entityId: string;
  entityName: string;
  currentStatus: EntityStatus;
  targetStatus: 'ACTIVE' | 'PAUSED';
  campaignIdForInvalidation?: string;
}): React.ReactElement {
  const activateMutation = useActivateCampaignMutation(entityId);
  const campaignStatusMutation = useUpdateCampaignStatusMutation(entityId);
  const adGroupStatusMutation = useUpdateAdGroupStatusMutation(campaignIdForInvalidation);

  const isActivating = targetStatus === 'ACTIVE';
  const entityLabel = entityType === 'CAMPAIGN' ? 'Campaign' : 'Ad Group / Ad Set';

  const handleConfirm = async (reason: string) => {
    if (entityType === 'AD_GROUP') {
      await adGroupStatusMutation.mutateAsync({
        adGroupId: entityId,
        body: {
          status: targetStatus,
          confirm: isActivating ? true : undefined,
          reason,
        },
      });
      return;
    }

    if (isActivating && currentStatus === 'PAUSED') {
      await activateMutation.mutateAsync({ confirm: true, reason });
    } else {
      await campaignStatusMutation.mutateAsync({
        status: targetStatus,
        confirm: isActivating ? true : undefined,
        reason,
      });
    }
  };

  return (
    <ConfirmWriteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${isActivating ? 'Activate' : 'Pause'} ${entityLabel}`}
      description={
        isActivating
          ? `Enabling "${entityName}" will allow ad spend to resume on the platform.`
          : `Pausing "${entityName}" will stop delivery while keeping performance data intact.`
      }
      diffRows={[
        { label: 'Target', before: entityName, after: entityName },
        { label: 'Status', before: currentStatus, after: targetStatus },
      ]}
      typeToConfirm={
        isActivating
          ? {
              expected: entityName,
              label: `Type "${entityName}" to confirm activation:`,
            }
          : undefined
      }
      confirmLabel={isActivating ? `Activate ${entityLabel}` : `Pause ${entityLabel}`}
      confirmVariant={isActivating ? 'default' : 'destructive'}
      successToastMessage={`${entityLabel} "${entityName}" set to ${targetStatus}.`}
      onConfirm={handleConfirm}
    />
  );
}
