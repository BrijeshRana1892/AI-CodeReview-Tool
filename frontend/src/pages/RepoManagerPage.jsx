import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useRepos, useDeleteRepo, useIndexRepo } from '../hooks/useRepos';
import { toast } from '../lib/toast';
import AddRepoDialog from '../components/AddRepoDialog';
import Badge from '../components/Badge';
import Skeleton from '../components/Skeleton';
import ErrorState from '../components/ErrorState';

export default function RepoManagerPage() {
  const { data, isLoading, isError, error } = useRepos();
  const remove = useDeleteRepo();
  const index = useIndexRepo();
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Repositories</h1>
          <p className="text-sm text-slate-500">
            Track public GitHub repos to review their pull requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Add repository
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : isError ? (
        <ErrorState error={error} title="Failed to load repositories" />
      ) : !data.length ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <div className="text-lg font-medium text-slate-800">No repos yet</div>
          <p className="mt-1 text-sm text-slate-500">
            Add a repository to start reviewing its pull requests.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {data.map((repo) => (
            <li key={repo.id} className="flex items-center justify-between px-5 py-4">
              <div className="min-w-0">
                <Link
                  to={`/repos/${repo.id}/pulls`}
                  className="text-base font-medium text-slate-900 hover:text-slate-700"
                >
                  {repo.fullName}
                </Link>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <span>default: {repo.defaultBranch}</span>
                  <Badge tone={repo.indexStatus}>index: {repo.indexStatus}</Badge>
                  {repo.chunkCount > 0 ? <span>{repo.chunkCount} chunks</span> : null}
                </div>
                {repo.indexStatus === 'running' ? (
                  <div
                    role="progressbar"
                    aria-label={`indexing ${repo.fullName}`}
                    aria-valuenow={repo.indexProgress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-slate-200"
                  >
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{ width: `${repo.indexProgress}%` }}
                    />
                  </div>
                ) : null}
                {repo.indexStatus === 'failed' && repo.indexError ? (
                  <p className="mt-1 text-xs text-red-600">{repo.indexError}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={repo.indexStatus === 'running'}
                  onClick={() =>
                    index.mutate(repo.id, {
                      onError: (err) => toast.error(`Could not start indexing: ${err.message}`),
                    })
                  }
                  aria-label={`index ${repo.fullName}`}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {repo.indexStatus === 'running'
                    ? 'Indexing…'
                    : repo.indexStatus === 'done'
                      ? 'Re-index'
                      : 'Index'}
                </button>
                <Link
                  to={`/repos/${repo.id}/pulls`}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                >
                  View PRs
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Remove ${repo.fullName}?`)) {
                      remove.mutate(repo.id, {
                        onError: (err) => toast.error(`Could not remove repo: ${err.message}`),
                      });
                    }
                  }}
                  className="rounded-md px-2 py-1 text-sm text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`delete ${repo.fullName}`}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AddRepoDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
