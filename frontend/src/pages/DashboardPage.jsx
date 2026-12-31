import { Link } from 'react-router-dom';
import { useRecentReviews, useReviewStats } from '../hooks/useReviews';
import { useRepos } from '../hooks/useRepos';
import { useHealth } from '../hooks/useSettings';
import Badge from '../components/Badge';
import ErrorState from '../components/ErrorState';
import Skeleton from '../components/Skeleton';

function StatCard({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

function Stats() {
  const { data, isLoading, isError, error } = useReviewStats();
  if (isLoading) return <Skeleton className="h-28" />;
  if (isError) return <ErrorState error={error} title="Failed to load statistics" />;
  const { reviews, repos, commentsBySeverity: s } = data;
  const total = s.info + s.warning + s.error + s.critical;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard
        label="Reviews run"
        value={reviews.total}
        hint={reviews.failed ? `${reviews.failed} failed` : null}
      />
      <StatCard label="Repos indexed" value={`${repos.indexed} / ${repos.total}`} />
      <StatCard
        label="Average review time"
        value={reviews.avgLatencyMs === null ? '–' : `${(reviews.avgLatencyMs / 1000).toFixed(1)}s`}
      />
      <StatCard
        label="Findings"
        value={total}
        hint={`${s.critical} critical, ${s.error} error, ${s.warning} warning`}
      />
    </div>
  );
}

function RecentReviews({ repoNames }) {
  const { data, isLoading, isError, error } = useRecentReviews();
  if (isLoading) return <Skeleton className="h-32" />;
  if (isError) return <ErrorState error={error} title="Failed to load reviews" />;
  if (!data.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        No reviews yet.{' '}
        <Link to="/repos" className="underline">
          Pick a repository
        </Link>{' '}
        and open a pull request to run one.
      </div>
    );
  }
  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {data.map((r) => (
        <li key={r.id}>
          <Link
            to={`/repos/${r.repoId}/pulls/${r.prNumber}`}
            className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-slate-50"
          >
            <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
              {repoNames[r.repoId] || 'Repository'} #{r.prNumber}
            </span>
            {r.status === 'completed' ? (
              <>
                <span className="text-xs text-slate-500">{r.comments.length} findings</span>
                <Badge tone={r.overallRisk}>{r.overallRisk} risk</Badge>
              </>
            ) : (
              <Badge tone={r.status}>{r.status}</Badge>
            )}
            <span className="hidden text-xs text-slate-400 sm:inline">
              {new Date(r.createdAt).toLocaleString()}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const SERVICES = [
  ['redis', 'Redis'],
  ['sqlite', 'SQLite'],
  ['github', 'GitHub'],
  ['openai', 'OpenAI'],
  ['pinecone', 'Pinecone'],
];
const healthTone = { ok: 'done', down: 'failed', mock: 'pending' };
const healthText = { skipped: 'not configured', disabled: 'not configured', mock: 'offline mock' };

function Health() {
  const { data, isLoading, isError, error } = useHealth();
  if (isLoading) return <Skeleton className="h-32" />;
  if (isError) return <ErrorState error={error} title="Backend is unreachable" />;
  return (
    <ul className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm">
      {SERVICES.map(([key, label]) => (
        <li key={key} className="flex items-center justify-between">
          <span className="text-slate-700">{label}</span>
          <Badge tone={healthTone[data[key]]}>{healthText[data[key]] || data[key]}</Badge>
        </li>
      ))}
    </ul>
  );
}

export default function DashboardPage() {
  const reposQ = useRepos();
  const repoNames = Object.fromEntries((reposQ.data ?? []).map((r) => [r.id, r.fullName]));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
      <Stats />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-700">Recent reviews</h2>
          <RecentReviews repoNames={repoNames} />
        </section>
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Services</h2>
          <Health />
        </section>
      </div>
    </div>
  );
}
