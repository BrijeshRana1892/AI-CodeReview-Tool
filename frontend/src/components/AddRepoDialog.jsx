import { useState } from 'react';
import Dialog from './Dialog';
import { useCreateRepo } from '../hooks/useRepos';

function parseInput(value) {
  const cleaned = value.trim();
  // accept "owner/name" OR "https://github.com/owner/name"
  const m = cleaned.match(/(?:github\.com\/)?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  if (!m) return null;
  return { owner: m[1], name: m[2] };
}

export default function AddRepoDialog({ open, onClose }) {
  const [value, setValue] = useState('');
  const [localError, setLocalError] = useState(null);
  const create = useCreateRepo();

  function reset() {
    setValue('');
    setLocalError(null);
    create.reset();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const parsed = parseInput(value);
    if (!parsed) {
      setLocalError('Enter "owner/name" or a GitHub URL');
      return;
    }
    setLocalError(null);
    try {
      await create.mutateAsync(parsed);
      reset();
      onClose();
    } catch {
      // fallthrough — mutation error rendered below
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Add repository"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block text-sm font-medium text-slate-700">
          Repository
          <input
            autoFocus
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="owner/name or https://github.com/owner/name"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            required
          />
        </label>
        {localError ? (
          <div className="text-sm text-red-600">{localError}</div>
        ) : null}
        {create.isError ? (
          <div className="text-sm text-red-600" role="alert">
            {create.error?.message || 'Failed to add repo'}
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              reset();
              onClose();
            }}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={create.isPending}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {create.isPending ? 'Adding…' : 'Add repo'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export { parseInput };
