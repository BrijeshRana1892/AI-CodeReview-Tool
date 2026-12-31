import { isActive, useLatestReview, usePostReview, useRunReview } from '../hooks/useReviews';
import { toast } from '../lib/toast';
import Badge from './Badge';
import CommentCard from './CommentCard';
import ErrorState from './ErrorState';
import Skeleton from './Skeleton';

function Notes({ title, items }) {
  if (!items?.length) return null;
  return (
    <details className="text-xs text-slate-500">
      <summary className="cursor-pointer">
        {title} ({items.length})
      </summary>
      <ul className="mt-1 list-inside list-disc">
        {items.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </details>
  );
}

function ReviewResult({ review, headSha }) {
  const m = review.metrics;
  return (
    <div className="space-y-4">
      {headSha && review.headSha !== headSha ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          This review is for an older commit ({review.headSha?.slice(0, 7)}). Run it again to cover
          the latest changes.
        </p>
      ) : null}
      <div>
        <div className="flex items-center gap-2 text-sm">
          <Badge tone={review.overallRisk}>{review.overallRisk} risk</Badge>
          <span className="text-slate-500">
            {review.comments.length} finding{review.comments.length === 1 ? '' : 's'}
          </span>
        </div>
        <p className="mt-2 max-w-prose text-sm text-slate-700">{review.summary}</p>
      </div>
      {review.warnings?.length ? (
        <ul className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {review.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      <div className="space-y-2">
        {review.comments.map((c) => (
          <CommentCard key={c.id} comment={c} showLocation />
        ))}
      </div>
      <Notes
        title="Skipped files"
        items={review.skippedFiles?.map((f) => `${f.file} (${f.reason})`)}
      />
      {m ? (
        <p className="text-xs text-slate-400">
          {review.model ? `${review.model} · ` : ''}
          {m.filesAnalyzed} files · {(m.latencyMs / 1000).toFixed(1)}s · {m.tokensIn + m.tokensOut}{' '}
          tokens · {m.cacheHits} cache hits
        </p>
      ) : null}
    </div>
  );
}

export default function ReviewPanel({ repoId, prNumber, headSha }) {
  const reviewQ = useLatestReview(repoId, prNumber);
  const run = useRunReview();
  const post = usePostReview();
  const review = reviewQ.data;
  const busy = run.isPending || isActive(review);

  function handlePost() {
    post.mutate(review.id, {
      onSuccess: () => toast.success('Review posted to GitHub'),
      onError: (err) => toast.error(`Could not post review: ${err.message}`),
    });
  }

  return (
    <section
      aria-label="AI review"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            AI review
          </h2>
          {review ? <Badge tone={review.status}>{review.status}</Badge> : null}
        </div>
        <div className="flex gap-2">
          {review?.status === 'completed' ? (
            <button
              type="button"
              onClick={handlePost}
              disabled={post.isPending || Boolean(review.postedAt)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {review.postedAt
                ? 'Posted to GitHub'
                : post.isPending
                  ? 'Posting…'
                  : 'Post to GitHub'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => run.mutate({ repoId, prNumber })}
            disabled={busy || reviewQ.isLoading}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? 'Reviewing…' : review ? 'Run again' : 'Run review'}
          </button>
        </div>
      </div>

      {run.isError ? <ErrorState error={run.error} title="Could not start review" /> : null}
      {review?.postError ? (
        <ErrorState error={{ message: review.postError }} title="Posting to GitHub failed" />
      ) : null}

      {reviewQ.isLoading ? (
        <Skeleton className="h-16" />
      ) : reviewQ.isError ? (
        <ErrorState error={reviewQ.error} title="Failed to load review" />
      ) : isActive(review) ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-500">
            {review.status === 'queued' ? 'Waiting to start…' : 'Analyzing changed files…'}
          </p>
          <Skeleton className="h-16" />
        </div>
      ) : review?.status === 'failed' ? (
        <ErrorState error={{ message: review.error }} title="Review failed" />
      ) : review ? (
        <ReviewResult review={review} headSha={headSha} />
      ) : (
        <p className="text-sm text-slate-500">
          No review yet. Index the repository first to give the reviewer context from the rest of
          the codebase.
        </p>
      )}
    </section>
  );
}
