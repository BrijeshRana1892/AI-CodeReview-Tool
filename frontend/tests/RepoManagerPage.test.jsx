import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { listRepos, createRepo, deleteRepo } = vi.hoisted(() => ({
  listRepos: vi.fn(),
  createRepo: vi.fn(),
  deleteRepo: vi.fn(),
}));

vi.mock('../src/api/client', () => ({
  default: {},
  api: {
    listRepos,
    createRepo,
    deleteRepo,
    getRepo: vi.fn(),
    listPulls: vi.fn(),
    getPull: vi.fn(),
    getPullDiff: vi.fn(),
  },
}));

import RepoManagerPage from '../src/pages/RepoManagerPage';

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <RepoManagerPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RepoManagerPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows empty state when no repos', async () => {
    listRepos.mockResolvedValueOnce([]);
    renderPage();
    expect(await screen.findByText(/no repos yet/i)).toBeInTheDocument();
  });

  it('lists tracked repos with index badge', async () => {
    listRepos.mockResolvedValueOnce([
      {
        id: 'r1',
        fullName: 'acme/widgets',
        defaultBranch: 'main',
        indexStatus: 'pending',
        chunkCount: 0,
      },
    ]);
    renderPage();
    expect(await screen.findByText('acme/widgets')).toBeInTheDocument();
    expect(screen.getByText(/index: pending/)).toBeInTheDocument();
  });

  it('submits new repo via dialog', async () => {
    const user = userEvent.setup();
    listRepos.mockResolvedValue([]);
    createRepo.mockResolvedValueOnce({
      id: 'r2',
      fullName: 'acme/new',
      defaultBranch: 'main',
      indexStatus: 'pending',
      chunkCount: 0,
    });

    renderPage();
    await screen.findByText(/no repos yet/i);

    await user.click(screen.getByRole('button', { name: /add repository/i }));
    const input = await screen.findByPlaceholderText(/owner\/name/i);
    await user.type(input, 'acme/new');
    await user.click(screen.getByRole('button', { name: /^add repo$/i }));

    await waitFor(() => expect(createRepo).toHaveBeenCalled());
    expect(createRepo.mock.calls[0][0]).toEqual({ owner: 'acme', name: 'new' });
  });

  it('rejects malformed input before calling API', async () => {
    const user = userEvent.setup();
    listRepos.mockResolvedValue([]);
    renderPage();
    await screen.findByText(/no repos yet/i);

    await user.click(screen.getByRole('button', { name: /add repository/i }));
    const input = await screen.findByPlaceholderText(/owner\/name/i);
    await user.type(input, 'nope');
    await user.click(screen.getByRole('button', { name: /^add repo$/i }));

    expect(await screen.findByText(/enter "owner\/name"/i)).toBeInTheDocument();
    expect(createRepo).not.toHaveBeenCalled();
  });
});
