import { Link, useParams } from 'react-router-dom';
import { useRepo, usePull, usePullDiff } from '../hooks/useRepos';
import DiffViewer from '../components/DiffViewer';
import Badge from '../components/Badge';
import Skeleton from '../components/Skeleton';
import ErrorState from '../components/ErrorState';

function pullTone(pull) {
  if (pull.mergedAt) return 'merged';
  if (pull.draft) return 'draft';
  return pull.state;
}

export default function PullDetailPage() {
  const { id, num } = useParams();
  const repoQ = useRepo(id);
  const pullQ = usePull(id, num);
  const diffQ = usePullDiff(id, num);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/repos/${id}/pulls`}
          className="text-xs font-medium text-slate-500 hover:text-slate-700"
        >
          ← Pull requests
        </Link>

        {pullQ.isLoading ? (
          <Skeleton className="mt-2 h-8 w-2/3" />
        ) : pullQ.isError ? (
          <ErrorState error={pullQ.error} title="Failed to load pull request" />
        ) : pullQ.data ? (
          <>
            <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold text-slate-900">
              <span>{pullQ.data.title}</span>
              <span className="font-mono text-base text-slate-400">
                #{pullQ.data.number}
              </span>
            </h1>
            <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
              <Badge tone={pullTone(pullQ.data)}>
                {pullQ.data.mergedAt
                  ? 'merged'
                  : pullQ.data.draft
                    ? 'draft'
                    : pullQ.data.state}
              </Badge>
              <span>
                {pullQ.data.user?.login} · {repoQ.data?.fullName} ·{' '}
                <span className="font-mono">
                  {pullQ.data.head.ref} → {pullQ.data.base.ref}
                </span>
              </span>
              <a
                href={pullQ.data.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto text-xs text-slate-500 underline hover:text-slate-700"
              >
                View on GitHub
              </a>
            </div>
            {pullQ.data.body ? (
              <p className="mt-3 max-w-prose whitespace-pre-wrap text-sm text-slate-600">
                {pullQ.data.body}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Diff
          </h2>
          <div className="rounded-md border border-dashed border-slate-300 px-3 py-1 text-xs text-slate-500">
            AI review lands in Phase 3–4
          </div>
        </div>
        {diffQ.isLoading ? (
          <Skeleton className="h-64" />
        ) : diffQ.isError ? (
          <ErrorState error={diffQ.error} title="Failed to load diff" />
        ) : (
          <DiffViewer diff={diffQ.data} />
        )}
      </section>
    </div>
  );
}
