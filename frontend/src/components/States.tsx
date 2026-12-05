import React from "react";
import { AlertCircle, Inbox } from "lucide-react";

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`animate-pulse rounded-control bg-slate-200/80 dark:bg-slate-800 ${className}`} />
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-4" aria-label="Loading dashboard metrics">
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5 space-y-2">
          <SkeletonBlock className="h-3 w-20" />
          <SkeletonBlock className="h-7 w-16" />
          <SkeletonBlock className="h-3 w-24" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
        <SkeletonBlock className="h-4 w-40 mb-4" />
        <SkeletonBlock className="h-56 w-full" />
      </div>
      <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
        <SkeletonBlock className="h-4 w-40 mb-4" />
        <SkeletonBlock className="h-56 w-full" />
      </div>
    </div>
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({ rows = 8, cols = 6 }) => (
  <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 space-y-2.5" aria-label="Loading table">
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: cols }).map((_, i) => (
        <SkeletonBlock key={i} className="h-3.5 w-full" />
      ))}
    </div>
    <div className="divide-y divide-[var(--vg-border)]">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="py-2.5 grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, c) => (
            <SkeletonBlock key={c} className="h-3.5 w-full" />
          ))}
        </div>
      ))}
    </div>
  </div>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="flex items-center justify-between gap-3 rounded-card border border-[#FECACA] bg-[#FEF2F2] dark:bg-[#450A0A] dark:border-[#7F1D1D] px-3.5 py-2.5 text-[13px] text-[#B91C1C] dark:text-[#FCA5A5]"
  >
    <div className="flex items-center gap-2 min-w-0">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span className="truncate">{message}</span>
    </div>
    {onRetry && (
      <button
        onClick={onRetry}
        className="px-2.5 py-1 text-[12px] font-medium rounded-control border border-[#FCA5A5] dark:border-[#991B1B] hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
      >
        Retry
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{ title: string; description: string; action?: React.ReactNode }> = ({
  title,
  description,
  action,
}) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-4 border border-dashed border-[var(--vg-border)] rounded-card bg-[var(--vg-surface)]">
    <Inbox className="h-7 w-7 text-[var(--vg-text-subtle)] mb-2" />
    <h3 className="text-[14px] font-semibold text-[var(--vg-text)]">{title}</h3>
    <p className="mt-1 text-[13px] text-[var(--vg-text-muted)] max-w-md">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
