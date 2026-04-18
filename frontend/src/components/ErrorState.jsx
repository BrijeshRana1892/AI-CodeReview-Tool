export default function ErrorState({ error, title = 'Something went wrong' }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4">
      <div className="text-sm font-medium text-red-800">{title}</div>
      <div className="mt-1 text-sm text-red-700">
        {error?.message || 'Unknown error'}
        {error?.code ? <span className="ml-2 text-xs text-red-600">({error.code})</span> : null}
      </div>
    </div>
  );
}
