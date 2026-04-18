import clsx from 'clsx';

export default function Skeleton({ className }) {
  return (
    <div
      role="status"
      aria-label="loading"
      className={clsx('animate-pulse rounded-md bg-slate-200', className)}
    />
  );
}
