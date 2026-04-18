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
  healthDeep: () => client.get('/health/deep').then((r) => r.data),

  listRepos: () => client.get('/repos').then((r) => r.data.items),
  getRepo: (id) => client.get(`/repos/${id}`).then((r) => r.data),
  createRepo: (body) => client.post('/repos', body).then((r) => r.data),
  deleteRepo: (id) => client.delete(`/repos/${id}`).then((r) => r.data),

  listPulls: (repoId, params = {}) =>
    client.get(`/repos/${repoId}/pulls`, { params }).then((r) => r.data),
  getPull: (repoId, num) =>
    client.get(`/repos/${repoId}/pulls/${num}`).then((r) => r.data),
  getPullDiff: (repoId, num) =>
    client.get(`/repos/${repoId}/pulls/${num}/diff`).then((r) => r.data),
};
