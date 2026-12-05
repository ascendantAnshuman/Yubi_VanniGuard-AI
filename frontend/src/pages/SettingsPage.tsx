import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";
import { PageHeader } from "../components/PageHeader";
import { DashboardSkeleton, ErrorBanner } from "../components/States";

interface SettingsPageProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ theme, onToggleTheme }) => {
  const { data: settings, isLoading, error, refetch } = useQuery({
    queryKey: ["system-settings"],
    queryFn: () => api.getSettings(),
  });

  if (isLoading) return <DashboardSkeleton />;
  if (error) return <ErrorBanner message={(error as Error).message || "Failed to load settings"} onRetry={() => refetch()} />;

  return (
    <div className="space-y-4 max-w-4xl">
      <PageHeader
        title="Settings"
        description="Runtime worker configuration, semantic integration status, data retention, and appearance. Credentials are never exposed."
      />

      {settings && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 space-y-2.5">
            <h2 className="text-[14px] font-semibold">Worker & Queue Bounds</h2>
            <div className="flex justify-between py-1.5 border-b border-[var(--vg-border)]">
              <span className="text-[var(--vg-text-muted)]">Worker Pool Size</span>
              <span className="font-mono font-medium tabular-nums">{settings.worker_count}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[var(--vg-border)]">
              <span className="text-[var(--vg-text-muted)]">Bounded Queue Capacity</span>
              <span className="font-mono font-medium tabular-nums">{settings.queue_max_size.toLocaleString()}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[var(--vg-border)]">
              <span className="text-[var(--vg-text-muted)]">Max Payload Bytes</span>
              <span className="font-mono font-medium tabular-nums">{settings.max_payload_bytes.toLocaleString()}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-[var(--vg-text-muted)]">Data Retention Window</span>
              <span className="font-mono font-medium tabular-nums">{settings.retention_days} days</span>
            </div>
          </div>

          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 space-y-2.5">
            <h2 className="text-[14px] font-semibold">Semantic AI & System Health</h2>
            <div className="flex justify-between py-1.5 border-b border-[var(--vg-border)]">
              <span className="text-[var(--vg-text-muted)]">Gemini Semantic Engine</span>
              <span className="font-medium">
                {settings.gemini_configured ? "Configured (Server-side Key)" : "Offline Mode (No Key Required)"}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[var(--vg-border)]">
              <span className="text-[var(--vg-text-muted)]">Target Model</span>
              <span className="font-mono">{settings.gemini_model}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[var(--vg-border)]">
              <span className="text-[var(--vg-text-muted)]">Database Health</span>
              <span className="font-mono text-[#15803D] dark:text-[#4ADE80] font-medium">
                {settings.system_health?.database}
              </span>
            </div>
            <div className="flex justify-between items-center py-1.5">
              <span className="text-[var(--vg-text-muted)]">Appearance Theme</span>
              <button
                type="button"
                onClick={onToggleTheme}
                className="h-7 px-3 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] hover:bg-[var(--vg-surface-muted)] text-[12px] font-medium"
              >
                {theme === "dark" ? "Switch to Light" : "Switch to Dark"}
              </button>
            </div>
          </div>
        </div>
      )}

      {settings?.notice && (
        <div className="p-3 rounded-card border border-[var(--vg-border)] bg-[var(--vg-surface)] text-[12px] text-[var(--vg-text-muted)]">
          {settings.notice}
        </div>
      )}
    </div>
  );
};
