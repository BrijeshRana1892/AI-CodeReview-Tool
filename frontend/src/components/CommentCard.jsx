import clsx from 'clsx';
import Markdown from 'react-markdown';
import Badge from './Badge';

const accents = {
  info: 'border-l-sky-400',
  warning: 'border-l-amber-400',
  error: 'border-l-orange-500',
  critical: 'border-l-red-600',
};

function Citation({ citation: c }) {
  if (c.source === 'rag:doc') {
    return (
      <a href={c.url} target="_blank" rel="noreferrer" className="underline hover:text-slate-700">
        {c.title}
      </a>
    );
  }
  return (
    <span className="font-mono">
      {c.file}
      {c.lines ? `:${c.lines}` : ''}
    </span>
  );
}

export default function CommentCard({ comment: c, showLocation = false }) {
  return (
    <article
      aria-label={`${c.severity}: ${c.title}`}
      className={clsx(
        'rounded-md border border-l-4 border-slate-200 bg-white p-3 text-sm',
        accents[c.severity],
      )}
    >
      <header className="flex flex-wrap items-center gap-2">
        <Badge tone={c.severity}>{c.severity}</Badge>
        <h4 className="font-medium text-slate-900">{c.title}</h4>
        <span className="text-xs text-slate-500">
          {c.category} · {Math.round(c.confidence * 100)}% confidence
        </span>
      </header>
      {showLocation ? (
        <div className="mt-1 break-all font-mono text-xs text-slate-500">
          {c.file}:{c.line}
          {c.endLine > c.line ? `-${c.endLine}` : ''}
        </div>
      ) : null}
      <div className="markdown mt-2 text-slate-700">
        <Markdown>{c.body}</Markdown>
      </div>
      {c.suggestion ? (
        <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-3 font-mono text-xs text-slate-100">
          {c.suggestion}
        </pre>
      ) : null}
      {c.citations?.length ? (
        <details className="mt-2 text-xs text-slate-500">
          <summary className="cursor-pointer">
            {c.citations.length} reference{c.citations.length > 1 ? 's' : ''}
          </summary>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {c.citations.map((ref, i) => (
              <li key={i}>
                <Citation citation={ref} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}
