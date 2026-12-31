import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export const isActive = (review) => ['queued', 'running'].includes(review?.status);

const pollWhile = (check) => (query) => (check(query.state.data) ? 2000 : false);

/** Newest review of a PR, polled until it completes or fails. */
export function useLatestReview(repoId, prNumber) {
  return useQuery({
    queryKey: ['reviews', repoId, String(prNumber)],
    queryFn: async () => (await api.listReviews({ repoId, prNumber, limit: 1 }))[0] ?? null,
    refetchInterval: pollWhile(isActive),
    enabled: Boolean(repoId && prNumber),
  });
}

export function useRecentReviews() {
  return useQuery({
    queryKey: ['reviews', 'recent'],
    queryFn: () => api.listReviews({ limit: 10 }),
    refetchInterval: pollWhile((items) => items?.some(isActive)),
    staleTime: 0,
  });
}

export function useReviewStats() {
  return useQuery({ queryKey: ['reviews', 'stats'], queryFn: api.reviewStats, staleTime: 0 });
}

export function useRunReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createReview,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reviews'] });
      // The review uses the latest commit, so refresh the diff to match.
      qc.invalidateQueries({ queryKey: ['pullDiff'] });
      qc.invalidateQueries({ queryKey: ['pull'] });
    },
  });
}

export function usePostReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.postReview,
    onSettled: () => qc.invalidateQueries({ queryKey: ['reviews'] }),
  });
}
