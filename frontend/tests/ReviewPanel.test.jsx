import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { review } from './fixtures';

const api = vi.hoisted(() => ({
  listReviews: vi.fn(),
  createReview: vi.fn(),
  postReview: vi.fn(),
}));
vi.mock('../src/api/client', () => ({ default: {}, api }));

import ReviewPanel from '../src/components/ReviewPanel';
import Toaster from '../src/components/Toaster';

function renderPanel(headSha = 'abc') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ReviewPanel repoId="r1" prNumber={7} headSha={headSha} />
      <Toaster />
    </QueryClientProvider>,
  );
}

describe('ReviewPanel', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.useRealTimers());

  it('goes from no review through queued and running to completed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    api.listReviews.mockResolvedValueOnce([]);
    api.createReview.mockResolvedValue({ reviewId: 'rev1' });
    renderPanel();
    expect(await screen.findByText(/no review yet/i)).toBeInTheDocument();

    api.listReviews
      .mockResolvedValueOnce([review({ status: 'queued', comments: [] })])
      .mockResolvedValueOnce([review({ status: 'running', comments: [] })])
      .mockResolvedValue([review()]);
    await user.click(screen.getByRole('button', { name: 'Run review' }));
    expect(api.createReview.mock.calls[0][0]).toEqual({ repoId: 'r1', prNumber: 7 });
    expect(await screen.findByText(/waiting to start/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reviewing…' })).toBeDisabled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(await screen.findByText(/analyzing changed files/i)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await screen.findByText('One serious problem.')).toBeInTheDocument();

    const calls = api.listReviews.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.listReviews).toHaveBeenCalledTimes(calls); // polling stopped
  });

  it('renders findings as safe markdown with references', async () => {
    api.listReviews.mockResolvedValue([review()]);
    const { container } = renderPanel();
    const card = await screen.findByRole('article', { name: /parameterized query/i });
    expect(within(card).getByText('values').tagName).toBe('STRONG');
    expect(container.querySelector('img')).toBeNull();
    expect(within(card).getByText('OWASP A03')).toHaveAttribute('href', 'https://owasp.org/a03');
    expect(within(card).getByText('src/db.js:1-9')).toBeInTheDocument();
    expect(within(card).getByText(/87% confidence/)).toBeInTheDocument();
    expect(screen.queryByText(/older commit/i)).toBeNull();
  });

  it('warns when the review is for an older commit', async () => {
    api.listReviews.mockResolvedValue([review({ warnings: ['No context for a.js'] })]);
    renderPanel('newer');
    expect(await screen.findByText(/older commit/i)).toBeInTheDocument();
    expect(screen.getByText('No context for a.js')).toBeInTheDocument();
  });

  it('shows failures and lets the user run again', async () => {
    api.listReviews.mockResolvedValue([review({ status: 'failed', error: 'OpenAI is down' })]);
    api.createReview.mockRejectedValue(new Error('Too many reviews requested'));
    renderPanel();
    expect(await screen.findByText('OpenAI is down')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run again' }));
    expect(await screen.findByText('Too many reviews requested')).toBeInTheDocument();
  });

  it('posts to GitHub once and reports errors', async () => {
    api.listReviews.mockResolvedValueOnce([review()]);
    api.postReview.mockRejectedValueOnce(new Error('GITHUB_TOKEN is not set'));
    renderPanel();
    const button = await screen.findByRole('button', { name: 'Post to GitHub' });
    api.listReviews.mockResolvedValueOnce([review()]);
    await userEvent.click(button);
    expect(await screen.findByText(/GITHUB_TOKEN is not set/)).toBeInTheDocument();

    api.postReview.mockResolvedValueOnce({ postedCommentIds: [1] });
    api.listReviews.mockResolvedValue([review({ postedAt: '2026-04-18T12:01:00Z' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Post to GitHub' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Posted to GitHub' })).toBeDisabled(),
    );
  });
});
