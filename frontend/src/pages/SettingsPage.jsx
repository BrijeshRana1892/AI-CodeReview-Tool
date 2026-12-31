import { useSettings, useUpdateSettings } from '../hooks/useSettings';
import { toast } from '../lib/toast';
import Badge from '../components/Badge';
import ErrorState from '../components/ErrorState';
import Skeleton from '../components/Skeleton';

function Section({ title, children }) {
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({ label, hint, checked, onChange, disabled }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="font-medium text-slate-800">{label}</span>
        <span className="block text-slate-500">{hint}</span>
      </span>
    </label>
  );
}

function SettingsForm({ settings: s }) {
  const update = useUpdateSettings();
  const save = (patch) =>
    update.mutate(patch, {
      onSuccess: () => toast.success('Settings saved'),
      onError: (err) => toast.error(`Could not save settings: ${err.message}`),
    });
  const mock = s.aiProvider === 'mock';

  return (
    <>
      <Section title="Model">
        {mock ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Running with AI_PROVIDER=mock. Reviews come from offline rules, not an AI model.
          </p>
        ) : null}
        <label className="block text-sm font-medium text-slate-700">
          Review model
          <select
            value={s.chatModel}
            disabled={update.isPending || mock}
            onChange={(e) => save({ chatModel: e.target.value })}
            className="mt-1 block rounded-md border border-slate-300 px-3 py-2 text-sm disabled:opacity-50"
          >
            {s.chatModels.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <p className="text-sm text-slate-500">
          Pull requests with more than 10 files always use {s.largePrModel}.
        </p>
      </Section>

      <Section title="Webhook">
        <div className="text-sm text-slate-600">
          Payload URL:{' '}
          <code className="break-all rounded bg-slate-100 px-1.5 py-0.5">
            {s.webhookUrl || `https://<your-tunnel>${s.webhookPath}`}
          </code>
          <p className="mt-1 text-slate-500">
            Send the “Pull requests” event and use GITHUB_WEBHOOK_SECRET as the secret.
            {s.webhookUrl ? '' : ' Set PUBLIC_URL to show the full address here.'}
          </p>
        </div>
        <Toggle
          label="Review automatically"
          hint="Start a review when a tracked pull request is opened or updated."
          checked={s.autoReview}
          disabled={update.isPending}
          onChange={(autoReview) => save({ autoReview })}
        />
        <Toggle
          label="Post automatic reviews to GitHub"
          hint="Comments are published under the account that owns GITHUB_TOKEN."
          checked={s.autoPost}
          disabled={update.isPending || !s.autoReview}
          onChange={(autoPost) => save({ autoPost })}
        />
      </Section>

      <Section title="API keys">
        <ul className="space-y-2 text-sm">
          {Object.entries(s.keys).map(([name, set]) => (
            <li key={name} className="flex items-center justify-between">
              <code>{name}</code>
              <Badge tone={set ? 'done' : 'default'}>{set ? 'set' : 'not set'}</Badge>
            </li>
          ))}
        </ul>
        <p className="text-sm text-slate-500">
          Keys are read from the server’s <code>.env</code> file. Edit it and restart the backend to
          change them.
        </p>
      </Section>
    </>
  );
}

export default function SettingsPage() {
  const { data, isLoading, isError, error } = useSettings();
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <ErrorState error={error} title="Failed to load settings" />
      ) : (
        <SettingsForm settings={data} />
      )}
    </div>
  );
}
