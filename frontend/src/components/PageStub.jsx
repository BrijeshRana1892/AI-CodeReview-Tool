export default function PageStub({ title, phase }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
        Coming in {phase}
      </div>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-3 max-w-prose text-slate-600">
        This page is intentionally empty during Phase 1 scaffolding. The
        architecture, data flow, and API contract live in <code>PLAN.md</code>;
        UI will land in later phases.
      </p>
    </div>
  );
}
