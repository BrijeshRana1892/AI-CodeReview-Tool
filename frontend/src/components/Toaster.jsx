import clsx from 'clsx';
import { useToasts } from '../lib/toast';

export default function Toaster() {
  const { items, dismiss } = useToasts();
  return (
    <div aria-live="polite" className="fixed bottom-4 right-4 z-50 w-80 space-y-2">
      {items.map((t) => (
        <div
          key={t.id}
          className={clsx(
            'flex items-start justify-between gap-3 rounded-lg border bg-white px-4 py-3 text-sm shadow-lg',
            t.tone === 'error'
              ? 'border-red-200 text-red-800'
              : 'border-emerald-200 text-emerald-800',
          )}
        >
          <span className="break-words">{t.message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
