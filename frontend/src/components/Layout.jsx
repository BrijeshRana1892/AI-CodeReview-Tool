import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import ErrorBoundary from './ErrorBoundary';
import Toaster from './Toaster';

const nav = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/repos', label: 'Repositories' },
  { to: '/settings', label: 'Settings' },
];

export default function Layout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-slate-900" aria-hidden />
            <div className="text-lg font-semibold">AI Code Review</div>
          </div>
          <nav className="flex gap-1">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  clsx(
                    'rounded-md px-3 py-1.5 text-sm font-medium transition',
                    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        {/* Keyed so that navigating away clears a crashed page. */}
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-400">
        AI reviews can be wrong. Verify findings before acting on them.
      </footer>
      <Toaster />
    </div>
  );
}
