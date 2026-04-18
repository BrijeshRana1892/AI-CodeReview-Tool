import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useRepo, usePulls } from '../hooks/useRepos';
import Badge from '../components/Badge';
import Skeleton from '../components/Skeleton';
import ErrorState from '../components/ErrorState';

const STATE_OPTIONS = ['open', 'closed', 'all'];

function pullTone(pull) {
  if (pull.mergedAt) return 'merged';
  if (pull.draft) return 'draft';
  return pull.state;
}

export default function PullListPage() {
  const { id } = useParams();
  const [state, setState] = useState('open');
  const [page, setPage] = useState(1);
  const repoQ = useRepo(id);
  const pullsQ = usePulls(id, { state, page });

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/repos"
          className="text-xs font-medium text-slate-500 hover:text-slate-700"
        >
          ← Repositories
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          {repoQ.data?.fullName || 'Pull requests'}
        </h1>
      </div>

      <div className="flex items-center gap-2">
        {STATE_OPTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setState(s);
              setPage(1);
            }}
            className={
              state === s
                ? 'rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white'
                : 'rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50'
            }
          >
            {s}
          </button>
        ))}
      </div>

      {pullsQ.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : pullsQ.isError ? (
        <ErrorState error={pullsQ.error} title="Failed to load pull requests" />
      ) : !pullsQ.data?.items?.length ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-slate-500">
          No pull requests in this state.
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {pullsQ.data.items.map((pull) => (
            <li key={pull.number}>
              <Link
                to={`/repos/${id}/pulls/${pull.number}`}
                className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-400">
                      #{pull.number}
                    </span>
                    <Badge tone={pullTone(pull)}>
                      {pull.mergedAt ? 'merged' : pull.draft ? 'draft' : pull.state}
                    </Badge>
                  </div>
                  <div className="mt-1 truncate text-base font-medium text-slate-900">
                    {pull.title}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    by {pull.user?.login || 'unknown'} · updated{' '}
                    {new Date(pull.updatedAt).toLocaleString()}
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs text-slate-500">
                  <div className="text-emerald-600">+{pull.additions ?? '?'}</div>
                  <div className="text-red-600">-{pull.deletions ?? '?'}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex justify-between text-sm">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-40"
        >
          ← Prev
        </button>
        <span className="text-slate-500">Page {page}</span>
        <button
          type="button"
          disabled={!pullsQ.data?.items?.length || pullsQ.data.items.length < 30}
          onClick={() => setPage((p) => p + 1)}
          className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-40"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
