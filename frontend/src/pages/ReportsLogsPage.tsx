import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import { api } from "../services/api";
import { PageHeader } from "../components/PageHeader";
import { CopyIdButton } from "../components/CopyIdButton";
import { RelativeTime } from "../components/RelativeTime";
import { DashboardSkeleton, ErrorBanner } from "../components/States";

export const ReportsLogsPage: React.FC = () => {
  const [page, setPage] = useState(1);

  const summaryQ = useQuery({
    queryKey: ["reports-summary"],
    queryFn: () => api.getReportSummary(),
  });

  const logsQ = useQuery({
    queryKey: ["audit-logs", page],
    queryFn: () => api.getAuditLogs(page),
  });

  const summary = summaryQ.data;
  const logs = logsQ.data?.items || [];
  const totalLogs = logsQ.data?.total || 0;
  const pageSize = logsQ.data?.page_size || 30;
  const totalPages = Math.max(1, Math.ceil(totalLogs / pageSize));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports"
        description="Compliance summaries, redacted audit exports (INV-013), and immutable policy-versioned event logs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                summaryQ.refetch();
                logsQ.refetch();
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-medium rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)] hover:bg-[var(--vg-surface-muted)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate Summary
            </button>
            <a
              href="/api/reports/export/csv"
              download="vaaniguard_audit_report.csv"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)] hover:bg-[var(--vg-surface-muted)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <a
              href="/api/reports/export/json"
              download="vaaniguard_audit_report.json"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E]"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </a>
          </div>
        }
      />

      {(summaryQ.error || logsQ.error) && (
        <ErrorBanner
          message={((summaryQ.error || logsQ.error) as Error).message || "Failed to load reports"}
          onRetry={() => {
            summaryQ.refetch();
            logsQ.refetch();
          }}
        />
      )}

      {(summaryQ.isLoading || logsQ.isLoading) && <DashboardSkeleton />}

      {summary && (
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 grid grid-cols-2 lg:grid-cols-4 gap-4 text-[12px]">
          <div>
            <div className="text-[var(--vg-text-muted)]">Audited Records</div>
            <div className="text-[20px] font-semibold tabular-nums mt-0.5">{summary.total_calls}</div>
          </div>
          <div>
            <div className="text-[var(--vg-text-muted)]">Compliance Rate</div>
            <div className="text-[20px] font-semibold tabular-nums mt-0.5 text-[#15803D] dark:text-[#4ADE80]">
              {summary.compliance_rate}%
            </div>
          </div>
          <div>
            <div className="text-[var(--vg-text-muted)]">Critical Violations</div>
            <div className="text-[20px] font-semibold tabular-nums mt-0.5 text-[#B91C1C] dark:text-[#F87171]">
              {summary.critical_violations}
            </div>
          </div>
          <div>
            <div className="text-[var(--vg-text-muted)]">Report Generated</div>
            <div className="font-mono text-[13px] mt-1.5">
              <RelativeTime value={summary.generated_at} />
            </div>
          </div>
        </div>
      )}

      <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--vg-border)] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold">Audit Log Trail (Redacted)</h2>
          <span className="text-[11px] font-mono text-[var(--vg-text-subtle)] tabular-nums">{totalLogs} entries</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
              <tr className="h-9">
                <th className="px-3 font-semibold">Time</th>
                <th className="px-3 font-semibold">Action</th>
                <th className="px-3 font-semibold">Actor</th>
                <th className="px-3 font-semibold">Target</th>
                <th className="px-3 font-semibold">Policy Version</th>
                <th className="px-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vg-border)]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--vg-text-muted)]">
                    No audit log entries recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="h-9 hover:bg-[var(--vg-surface-muted)]/50">
                    <td className="px-3 text-[var(--vg-text-muted)] whitespace-nowrap">
                      <RelativeTime value={log.created_at} />
                    </td>
                    <td className="px-3 font-mono font-medium whitespace-nowrap">{log.action}</td>
                    <td className="px-3 text-[var(--vg-text-muted)] whitespace-nowrap">{log.actor}</td>
                    <td className="px-3 font-mono whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <span>{log.target_id}</span>
                        <CopyIdButton value={log.target_id} />
                      </span>
                    </td>
                    <td className="px-3 font-mono whitespace-nowrap">
                      {log.policy_version ? `v${log.policy_version}` : "—"}
                    </td>
                    <td className="px-3 text-[var(--vg-text-muted)] max-w-md truncate">{log.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalLogs > pageSize && (
          <div className="flex items-center justify-between px-3.5 py-2 border-t border-[var(--vg-border)] text-[12px] text-[var(--vg-text-muted)]">
            <span className="tabular-nums">Page {page} / {totalPages}</span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="p-1 rounded-control border border-[var(--vg-border)] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1 rounded-control border border-[var(--vg-border)] disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
