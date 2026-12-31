import axios from 'axios';

const client = axios.create({
  baseURL: '/api',
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json' },
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    const payload = err?.response?.data?.error;
    if (payload) {
      err.code = payload.code;
      err.message = payload.message || err.message;
      err.details = payload.details;
    }
    return Promise.reject(err);
  },
);

export default client;

export const api = {
  health: () => client.get('/health').then((r) => r.data),
  healthDeep: () =>
    client
      // 503 still carries the per-service status we want to show.
      .get('/health/deep', { validateStatus: (s) => s === 200 || s === 503 })
      .then((r) => r.data),

  listRepos: () => client.get('/repos').then((r) => r.data.items),
  getRepo: (id) => client.get(`/repos/${id}`).then((r) => r.data),
  createRepo: (body) => client.post('/repos', body).then((r) => r.data),
  deleteRepo: (id) => client.delete(`/repos/${id}`).then((r) => r.data),

  indexRepo: (id) => client.post(`/repos/${id}/index`).then((r) => r.data),

  listPulls: (repoId, params = {}) =>
    client.get(`/repos/${repoId}/pulls`, { params }).then((r) => r.data),
  getPull: (repoId, num) => client.get(`/repos/${repoId}/pulls/${num}`).then((r) => r.data),
  getPullDiff: (repoId, num) =>
    client.get(`/repos/${repoId}/pulls/${num}/diff`).then((r) => r.data),

  createReview: (body) => client.post('/reviews', body).then((r) => r.data),
  getReview: (id) => client.get(`/reviews/${id}`).then((r) => r.data),
  listReviews: (params = {}) => client.get('/reviews', { params }).then((r) => r.data.items),
  reviewStats: () => client.get('/reviews/stats').then((r) => r.data),
  postReview: (id) => client.post(`/reviews/${id}/post-to-github`).then((r) => r.data),

  getSettings: () => client.get('/settings').then((r) => r.data),
  updateSettings: (body) => client.put('/settings', body).then((r) => r.data),
};
