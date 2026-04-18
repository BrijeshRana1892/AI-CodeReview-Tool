import clsx from 'clsx';

function changeClass(type) {
  if (type === 'add') return 'bg-emerald-50 text-emerald-900';
  if (type === 'del') return 'bg-red-50 text-red-900';
  return 'text-slate-700';
}

function prefix(type) {
  if (type === 'add') return '+';
  if (type === 'del') return '-';
  return ' ';
}

function DiffHunk({ chunk }) {
  return (
    <div className="font-mono text-xs">
      <div className="bg-slate-100 px-4 py-1 text-slate-500" aria-label="hunk-header">
        {chunk.content}
      </div>
      {chunk.changes.map((ch, i) => (
        <div
          key={i}
          className={clsx('grid grid-cols-[3rem_3rem_1fr] px-2 py-0.5', changeClass(ch.type))}
        >
          <span className="select-none text-right text-slate-400">
            {ch.type === 'add' ? '' : ch.ln1 ?? ch.ln ?? ''}
          </span>
          <span className="select-none text-right text-slate-400">
            {ch.type === 'del' ? '' : ch.ln2 ?? ch.ln ?? ''}
          </span>
          <span className="whitespace-pre">
            {prefix(ch.type)}
            {ch.content?.slice(1) ?? ''}
          </span>
        </div>
      ))}
    </div>
  );
}

function DiffFile({ file }) {
  const path = file.to && file.to !== '/dev/null' ? file.to : file.from;
  return (
    <section
      aria-label={`diff for ${path}`}
      className="overflow-hidden rounded-lg border border-slate-200 bg-white"
    >
      <header className="flex items-center justify-between bg-slate-50 px-4 py-2">
        <div className="font-mono text-sm text-slate-700">{path}</div>
        <div className="text-xs text-slate-500">
          <span className="text-emerald-600">+{file.additions}</span>{' '}
          <span className="text-red-600">-{file.deletions}</span>
        </div>
      </header>
      {file.chunks.map((c, i) => (
        <DiffHunk key={i} chunk={c} />
      ))}
    </section>
  );
}

export default function DiffViewer({ diff }) {
  if (!diff || !diff.files?.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-slate-500">
        No file changes to show.
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {diff.files.map((f, i) => (
        <DiffFile key={`${f.to || f.from}-${i}`} file={f} />
      ))}
    </div>
  );
}

export { DiffFile, DiffHunk };
