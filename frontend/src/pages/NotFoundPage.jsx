import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Not found</h1>
      <p className="mt-2 text-slate-600">
        There is no page at this address.{' '}
        <Link to="/" className="underline">
          Go to the dashboard
        </Link>
      </p>
    </div>
  );
}
