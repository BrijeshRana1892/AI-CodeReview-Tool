import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export function useRepos() {
  return useQuery({
    queryKey: ['repos'],
    queryFn: api.listRepos,
    // Follow indexing progress while any repo is being indexed.
    refetchInterval: (q) => (q.state.data?.some((r) => r.indexStatus === 'running') ? 2000 : false),
  });
}

export function useRepo(id) {
  return useQuery({
    queryKey: ['repos', id],
    queryFn: () => api.getRepo(id),
    enabled: Boolean(id),
  });
}

export function useCreateRepo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createRepo,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repos'] }),
  });
}

export function useDeleteRepo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteRepo,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repos'] }),
  });
}

export function useIndexRepo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.indexRepo,
    onSettled: () => qc.invalidateQueries({ queryKey: ['repos'] }),
  });
}

export function usePulls(repoId, params = {}) {
  return useQuery({
    queryKey: ['pulls', repoId, params],
    queryFn: () => api.listPulls(repoId, params),
    enabled: Boolean(repoId),
  });
}

export function usePull(repoId, num) {
  return useQuery({
    queryKey: ['pull', repoId, num],
    queryFn: () => api.getPull(repoId, num),
    enabled: Boolean(repoId && num),
  });
}

export function usePullDiff(repoId, num) {
  return useQuery({
    queryKey: ['pullDiff', repoId, num],
    queryFn: () => api.getPullDiff(repoId, num),
    enabled: Boolean(repoId && num),
  });
}
