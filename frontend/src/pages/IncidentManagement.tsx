import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Columns, Table2, X } from "lucide-react";
import { api } from "../services/api";
import type { IncidentItem, IncidentStatus } from "../types/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { CopyIdButton } from "../components/CopyIdButton";
import { RelativeTime } from "../components/RelativeTime";
import { EmptyState, ErrorBanner, TableSkeleton } from "../components/States";
import { useToast } from "../components/Toast";

const COLUMNS: Array<{ status: IncidentStatus; label: string }> = [
  { status: "open", label: "Open" },
  { status: "under_review", label: "Under Review" },
  { status: "resolved", label: "Resolved" },
];

export const IncidentManagement: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<"kanban" | "table">("table");
  const [statusFilter, setStatusFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [selected, setSelected] = useState<IncidentItem | null>(null);

  const [editStatus, setEditStatus] = useState<IncidentStatus>("open");
  const [reviewer, setReviewer] = useState("");
  const [notes, setNotes] = useState("");
  const [remediation, setRemediation] = useState("");
  const [saving, setSaving] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["incidents-list", statusFilter, severityFilter],
    queryFn: () => api.listIncidents({ status: statusFilter, severity: severityFilter }),
  });

  const openDrawer = (inc: IncidentItem) => {
    setSelected(inc);
    setEditStatus(inc.status);
    setReviewer(inc.assigned_reviewer || "");
    setNotes(inc.review_notes || "");
    setRemediation(inc.remediation || "");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const updated = await api.updateIncident(selected.incident_id, {
        status: editStatus,
        assigned_reviewer: reviewer,
        review_notes: notes,
        remediation,
      });
      setSelected(updated);
      toast.success(`${updated.incident_id} moved to ${updated.status.replace("_", " ")}`);
      await queryClient.invalidateQueries({ queryKey: ["incidents-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to update incident");
    } finally {
      setSaving(false);
    }
  };

  const items = data?.items || [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Incidents"
        description="Triage medium, high, and critical violations. Preserved violation evidence remains immutable after resolution."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter incident status"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            >
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="under_review">Under review</option>
              <option value="resolved">Resolved</option>
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              aria-label="Filter incident severity"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            >
              <option value="all">All severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
            </select>

            <div className="inline-flex rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1 h-7 px-2 text-[12px] font-medium rounded-[3px] ${
                  viewMode === "table" ? "bg-[#0F766E] text-white" : "text-[var(--vg-text-muted)]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1 h-7 px-2 text-[12px] font-medium rounded-[3px] ${
                  viewMode === "kanban" ? "bg-[#0F766E] text-white" : "text-[var(--vg-text-muted)]"
                }`}
              >
                <Columns className="h-3.5 w-3.5" />
                Board
              </button>
            </div>
          </div>
        }
      />

      {error && <ErrorBanner message={(error as Error).message || "Failed to load incidents"} onRetry={() => refetch()} />}
      {isLoading && <TableSkeleton rows={8} cols={6} />}

      {!isLoading && items.length === 0 ? (
        <EmptyState
          title="No incidents in queue"
          description="Medium, high, and critical violations automatically generate compliance incidents here."
        />
      ) : null}

      {!isLoading && items.length > 0 && viewMode === "table" && (
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                <tr className="h-9">
                  <th className="px-3 font-semibold">Incident ID</th>
                  <th className="px-3 font-semibold">Call ID</th>
                  <th className="px-3 font-semibold">Policy</th>
                  <th className="px-3 font-semibold">Severity</th>
                  <th className="px-3 font-semibold">Status</th>
                  <th className="px-3 font-semibold">Reviewer</th>
                  <th className="px-3 font-semibold text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--vg-border)]">
                {items.map((inc) => (
                  <tr
                    key={inc.incident_id}
                    onClick={() => openDrawer(inc)}
                    className="h-9 hover:bg-[var(--vg-surface-muted)]/70 cursor-pointer"
                  >
                    <td className="px-3 font-mono font-medium whitespace-nowrap">{inc.incident_id}</td>
                    <td className="px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <span className="inline-flex items-center gap-1">
                        <Link
                          to={`/calls/${encodeURIComponent(inc.call_id)}`}
                          className="font-mono text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                        >
                          {inc.call_id}
                        </Link>
                        <CopyIdButton value={inc.call_id} />
                      </span>
                    </td>
                    <td className="px-3 max-w-xs truncate">
                      <span className="font-mono text-[var(--vg-text-subtle)] mr-1.5">{inc.policy_id}</span>
                      {inc.policy_name}
                    </td>
                    <td className="px-3 whitespace-nowrap">
                      <SeverityBadge value={inc.severity} />
                    </td>
                    <td className="px-3 whitespace-nowrap">
                      <SeverityBadge value={inc.status} />
                    </td>
                    <td className="px-3 text-[var(--vg-text-muted)] whitespace-nowrap">
                      {inc.assigned_reviewer || "Unassigned"}
                    </td>
                    <td className="px-3 text-right text-[var(--vg-text-muted)] whitespace-nowrap">
                      <RelativeTime value={inc.updated_at || inc.created_at} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!isLoading && items.length > 0 && viewMode === "kanban" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          {COLUMNS.map((col) => {
            const colItems = items.filter((i) => i.status === col.status);
            return (
              <div key={col.status} className="bg-[var(--vg-surface-muted)]/70 border border-[var(--vg-border)] rounded-card p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[12px] font-semibold">
                  <span>{col.label}</span>
                  <span className="font-mono text-[11px] text-[var(--vg-text-subtle)] tabular-nums">{colItems.length}</span>
                </div>
                <div className="space-y-2 max-h-[600px] overflow-y-auto pr-0.5">
                  {colItems.map((inc) => (
                    <button
                      key={inc.incident_id}
                      type="button"
                      onClick={() => openDrawer(inc)}
                      className="w-full text-left p-3 rounded-card border border-[var(--vg-border)] bg-[var(--vg-surface)] hover:border-[#0F766E] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold">{inc.incident_id}</span>
                        <SeverityBadge value={inc.severity} />
                      </div>
                      <div className="text-[12px] font-medium">
                        <span className="font-mono text-[#0F766E] dark:text-[#2DD4BF] mr-1">{inc.policy_id}</span>
                        {inc.policy_name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--vg-text-muted)] line-clamp-2">{inc.evidence}</div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40"
          onClick={() => setSelected(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Incident detail drawer"
        >
          <div
            className="w-full max-w-md h-full bg-[var(--vg-surface)] border-l border-[var(--vg-border)] p-5 overflow-y-auto flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--vg-border)]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[15px] font-semibold">{selected.incident_id}</span>
                  <SeverityBadge value={selected.severity} />
                  <SeverityBadge value={selected.status} />
                </div>
                <Link
                  to={`/calls/${encodeURIComponent(selected.call_id)}`}
                  className="text-[12px] font-mono text-[#0F766E] dark:text-[#2DD4BF] hover:underline mt-1 inline-block"
                >
                  Inspect {selected.call_id} →
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close drawer"
                className="p-1 rounded-control text-[var(--vg-text-subtle)] hover:text-[var(--vg-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)] mb-1">
                Preserved Evidence (Immutable)
              </div>
              <div className="p-2.5 rounded-control bg-[#FEF2F2] dark:bg-[#450A0A]/60 border border-[#FECACA] dark:border-[#7F1D1D] font-mono text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
                {selected.evidence}
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-[12px]">
              <div>
                <label className="block font-medium text-[var(--vg-text-muted)] mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as IncidentStatus)}
                  className="w-full h-8 px-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                >
                  <option value="open">Open</option>
                  <option value="under_review">Under Review</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[var(--vg-text-muted)] mb-1">Assigned Reviewer</label>
                <input
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  placeholder="e.g. compliance_lead"
                  className="w-full h-8 px-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                />
              </div>

              <div>
                <label className="block font-medium text-[var(--vg-text-muted)] mb-1">Investigation Notes</label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Record analyst review rationale..."
                  className="w-full p-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                />
              </div>

              <div>
                <label className="block font-medium text-[var(--vg-text-muted)] mb-1">Remediation Plan</label>
                <textarea
                  rows={3}
                  value={remediation}
                  onChange={(e) => setRemediation(e.target.value)}
                  className="w-full p-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full h-9 rounded-control bg-[#0F766E] text-white font-medium hover:bg-[#0D655E] disabled:opacity-50"
              >
                {saving ? "Saving..." : "Update Incident"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
