import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: api.getSettings });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.updateSettings,
    onSuccess: (data) => qc.setQueryData(['settings'], data),
  });
}

export function useHealth() {
  return useQuery({ queryKey: ['health'], queryFn: api.healthDeep });
}
