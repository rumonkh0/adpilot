import type {
  CreateConnectionRequest,
  Platform,
  UpdateConnectionRequest,
} from '@adpilot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { systemKeys } from '@/core/api';
import { connectionsApi } from './api';

export const connectionKeys = {
  all: ['ops', 'connections'] as const,
  list: ['ops', 'connections', 'list'] as const,
  health: ['ops', 'connections', 'health'] as const,
};

export function useConnectionsList() {
  return useQuery({
    queryKey: connectionKeys.list,
    queryFn: ({ signal }) => connectionsApi.list(signal),
  });
}

export function useConnectionsHealth() {
  return useQuery({
    queryKey: connectionKeys.health,
    queryFn: ({ signal }) => connectionsApi.getHealth(signal),
  });
}

export function useTestConnectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { platform: Platform; connectionId: string }) =>
      connectionsApi.testConnection(input.platform, input.connectionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: connectionKeys.all });
    },
  });
}

export function useCreateConnectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateConnectionRequest) => connectionsApi.create(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: connectionKeys.all });
      await queryClient.invalidateQueries({ queryKey: systemKeys.accounts });
    },
  });
}

export function useUpdateConnectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { connectionId: string; body: UpdateConnectionRequest }) =>
      connectionsApi.update(input.connectionId, input.body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: connectionKeys.all });
      await queryClient.invalidateQueries({ queryKey: systemKeys.accounts });
    },
  });
}
