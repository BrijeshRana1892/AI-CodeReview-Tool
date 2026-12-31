import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../src/App';

vi.mock('../src/api/client', () => ({
  default: {},
  api: {
    listRepos: vi.fn(async () => []),
    getRepo: vi.fn(async () => null),
    listPulls: vi.fn(async () => ({ items: [], page: 1, perPage: 30 })),
    getPull: vi.fn(async () => null),
    getPullDiff: vi.fn(async () => ({ headSha: '', raw: '', files: [] })),
    createRepo: vi.fn(async () => ({})),
    deleteRepo: vi.fn(async () => ({})),
    listReviews: vi.fn(async () => []),
    reviewStats: vi.fn(() => new Promise(() => {})),
    healthDeep: vi.fn(() => new Promise(() => {})),
    getSettings: vi.fn(() => new Promise(() => {})),
  },
}));

function renderAt(path) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders dashboard at /', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { name: /dashboard/i })).toBeInTheDocument();
  });

  it('renders all primary nav links', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: /dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /repositories/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument();
  });

  it('renders Repositories page at /repos', () => {
    renderAt('/repos');
    expect(screen.getByRole('heading', { name: /repositories/i })).toBeInTheDocument();
  });

  it('renders Settings page at /settings', () => {
    renderAt('/settings');
    expect(screen.getByRole('heading', { name: /settings/i })).toBeInTheDocument();
  });

  it('renders Not found for unknown route', () => {
    renderAt('/definitely-not-a-route');
    expect(screen.getByRole('heading', { name: /not found/i })).toBeInTheDocument();
  });
});
