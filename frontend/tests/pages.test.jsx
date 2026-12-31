import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { review } from './fixtures';

const api = vi.hoisted(() =>
  Object.fromEntries(
    [
      'listRepos',
      'getRepo',
      'listPulls',
      'getPull',
      'getPullDiff',
      'listReviews',
      'reviewStats',
      'healthDeep',
      'getSettings',
      'updateSettings',
    ].map((name) => [name, vi.fn()]),
  ),
);
vi.mock('../src/api/client', () => ({ default: {}, api }));

import App from '../src/App';
import ErrorBoundary from '../src/components/ErrorBoundary';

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

const repo = { id: 'r1', fullName: 'acme/widgets', defaultBranch: 'main', indexStatus: 'done' };
const pull = {
  number: 7,
  title: 'Simplify lookup',
  state: 'open',
  user: { login: 'alice' },
  head: { ref: 'f', sha: 'abc' },
  base: { ref: 'main' },
  updatedAt: '2026-04-18T12:00:00Z',
};
const diff = {
  headSha: 'abc',
  files: [
    {
      from: 'src/hello.js',
      to: 'src/hello.js',
      additions: 1,
      deletions: 1,
      chunks: [
        {
          content: '@@ -1,2 +1,2 @@',
          changes: [
            { type: 'normal', ln1: 1, ln2: 1, content: ' a' },
            { type: 'del', ln: 2, content: '-b' },
            { type: 'add', ln: 2, content: '+c' },
          ],
        },
      ],
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  api.listRepos.mockResolvedValue([repo]);
  api.getRepo.mockResolvedValue(repo);
});

describe('DashboardPage', () => {
  it('shows statistics, recent reviews and service health', async () => {
    api.reviewStats.mockResolvedValue({
      reviews: { total: 4, completed: 3, failed: 1, avgLatencyMs: 2500 },
      repos: { total: 2, indexed: 1 },
      commentsBySeverity: { info: 1, warning: 2, error: 0, critical: 3 },
    });
    api.listReviews.mockResolvedValue([
      review(),
      review({ id: 'rev2', status: 'failed', prNumber: 8 }),
    ]);
    api.healthDeep.mockResolvedValue({ redis: 'down', sqlite: 'ok', openai: 'skipped' });
    renderAt('/');
    expect(await screen.findByText('2.5s')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('1 failed')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /acme\/widgets #7/ })).toHaveAttribute(
      'href',
      '/repos/r1/pulls/7',
    );
    expect(await screen.findByText('down')).toBeInTheDocument();
    expect(screen.getByText('not configured')).toBeInTheDocument();
  });

  it('shows errors and the empty state', async () => {
    api.reviewStats.mockRejectedValue(new Error('stats broke'));
    api.healthDeep.mockRejectedValue(new Error('offline'));
    api.listReviews.mockResolvedValue([]);
    renderAt('/');
    expect(await screen.findByText('stats broke')).toBeInTheDocument();
    expect(await screen.findByText(/backend is unreachable/i)).toBeInTheDocument();
    expect(await screen.findByText(/no reviews yet/i)).toBeInTheDocument();
  });
});

describe('PullDetailPage', () => {
  beforeEach(() => {
    api.getPull.mockResolvedValue(pull);
    api.getPullDiff.mockResolvedValue(diff);
  });

  it('places findings inline under the head-side line', async () => {
    api.listReviews.mockResolvedValue([review()]);
    renderAt('/repos/r1/pulls/7');
    const file = await screen.findByLabelText('diff for src/hello.js');
    expect(await within(file).findAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /simplify lookup/i })).toBeInTheDocument();
  });

  it('does not place findings from another commit', async () => {
    api.listReviews.mockResolvedValue([review({ headSha: 'old' })]);
    renderAt('/repos/r1/pulls/7');
    const file = await screen.findByLabelText('diff for src/hello.js');
    await screen.findByText(/older commit/i);
    expect(within(file).queryByRole('article')).toBeNull();
  });
});

it('PullListPage lists pulls and filters by state', async () => {
  api.listPulls.mockResolvedValue({ items: [pull], page: 1 });
  renderAt('/repos/r1/pulls');
  expect(await screen.findByText('Simplify lookup')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'closed' }));
  await waitFor(() =>
    expect(api.listPulls).toHaveBeenLastCalledWith('r1', { state: 'closed', page: 1 }),
  );
});

describe('SettingsPage', () => {
  const settings = {
    chatModel: 'gpt-4o-mini',
    chatModels: ['gpt-4o-mini', 'gpt-4o'],
    largePrModel: 'gpt-4o',
    autoReview: true,
    autoPost: true,
    aiProvider: 'openai',
    keys: { GITHUB_TOKEN: true, OPENAI_API_KEY: false },
    webhookPath: '/api/webhooks/github',
    webhookUrl: null,
  };

  it('saves the model and webhook toggles', async () => {
    api.getSettings.mockResolvedValue(settings);
    api.updateSettings.mockImplementation(async (p) => ({ ...settings, ...p }));
    renderAt('/settings');
    const select = await screen.findByLabelText(/review model/i);
    await userEvent.selectOptions(select, 'gpt-4o');
    await waitFor(() => expect(select).toHaveValue('gpt-4o'));
    await userEvent.click(screen.getByLabelText(/post automatic reviews/i));
    await waitFor(() =>
      expect(api.updateSettings.mock.calls.map(([p]) => p)).toEqual([
        { chatModel: 'gpt-4o' },
        { autoPost: false },
      ]),
    );
    expect(screen.getByText('not set')).toBeInTheDocument();
  });

  it('says so when running on the mock provider', async () => {
    api.getSettings.mockResolvedValue({ ...settings, aiProvider: 'mock' });
    renderAt('/settings');
    expect(await screen.findByText(/not an AI model/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/review model/i)).toBeDisabled();
  });
});

it('ErrorBoundary contains a crashing page', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  function Boom() {
    throw new Error('kaput');
  }
  render(
    <ErrorBoundary>
      <Boom />
    </ErrorBoundary>,
  );
  expect(screen.getByText('kaput')).toBeInTheDocument();
  spy.mockRestore();
});
