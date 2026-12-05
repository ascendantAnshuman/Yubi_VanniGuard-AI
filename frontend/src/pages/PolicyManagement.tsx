import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { CheckCircle2, Lock, Search, X } from "lucide-react";
import { api } from "../services/api";
import type { PolicyItem, RiskSeverity } from "../types/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { RelativeTime } from "../components/RelativeTime";
import { EmptyState, ErrorBanner, TableSkeleton } from "../components/States";
import { useToast } from "../components/Toast";
import { toYamlString } from "../utils/format";

const columnHelper = createColumnHelper<PolicyItem>();

export const PolicyManagement: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [category, setCategory] = useState("all");
  const [selected, setSelected] = useState<PolicyItem | null>(null);
  const [configFormat, setConfigFormat] = useState<"yaml" | "json">("yaml");
  const [validationRes, setValidationRes] = useState<{ valid: boolean; errors: string[] } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get("search");
    if (q !== null) setSearch(q);
  }, [searchParams]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["policies-list", search, category],
    queryFn: () => api.listPolicies({ search, category }),
  });

  const handleToggle = async (e: React.MouseEvent, pol: PolicyItem) => {
    e.stopPropagation();
    setActionError(null);
    try {
      const updated = await api.updatePolicy(pol.policy_id, { enabled: !pol.enabled });
      if (selected?.policy_id === updated.policy_id) setSelected(updated);
      toast.success(`${updated.policy_id} ${updated.enabled ? "enabled" : "disabled"}`);
      await queryClient.invalidateQueries({ queryKey: ["policies-list"] });
    } catch (err: any) {
      setActionError(err.message);
      toast.error(err.message);
    }
  };

  const handleSeverityChange = async (pol: PolicyItem, sev: RiskSeverity) => {
    setActionError(null);
    try {
      const updated = await api.updatePolicy(pol.policy_id, { severity: sev });
      if (selected?.policy_id === updated.policy_id) setSelected(updated);
      toast.success(`${updated.policy_id} severity updated to ${sev}`);
      await queryClient.invalidateQueries({ queryKey: ["policies-list"] });
    } catch (err: any) {
      setActionError(err.message);
      toast.error(err.message);
    }
  };

  const handleValidateSelected = async (pol: PolicyItem) => {
    try {
      const res = await api.validatePolicy(pol);
      setValidationRes(res);
      if (res.valid) toast.success(`${pol.policy_id} schema validated`);
    } catch (err: any) {
      setValidationRes({ valid: false, errors: [err.message || "Validation failed"] });
    }
  };

  const openDetail = (pol: PolicyItem) => {
    setSelected(pol);
    setValidationRes(null);
  };

  const policies = data?.policies || [];
  const history = data?.version_history || [];

  const columns = useMemo(
    () => [
      columnHelper.accessor("policy_id", {
        header: "Policy ID",
        cell: (info) => (
          <span className="font-mono font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor("name", {
        header: "Name",
        cell: (info) => {
          const pol = info.row.original;
          return (
            <div className="flex items-center gap-1.5 max-w-sm truncate">
              <span className="font-medium truncate">{info.getValue()}</span>
              {pol.mandatory_invariant && (
                <span
                  title="Invariant-protected policy cannot be disabled"
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-control text-[10px] font-medium bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border border-[var(--vg-border)] shrink-0"
                >
                  <Lock className="h-2.5 w-2.5" />
                  Protected
                </span>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("category", {
        header: "Category",
        cell: (info) => <span className="font-mono text-[11px] text-[var(--vg-text-muted)]">{info.getValue()}</span>,
      }),
      columnHelper.accessor("severity", {
        header: "Severity",
        cell: (info) => {
          const pol = info.row.original;
          return (
            <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2">
              <select
                value={pol.severity}
                onChange={(e) => handleSeverityChange(pol, e.target.value as RiskSeverity)}
                aria-label={`Severity for ${pol.policy_id}`}
                className="h-6 px-1.5 text-[11px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          );
        },
      }),
      columnHelper.accessor("version", {
        header: "Version",
        cell: (info) => <span className="font-mono text-[var(--vg-text-muted)]">v{info.getValue()}</span>,
      }),
      columnHelper.accessor("enabled", {
        header: () => <div className="text-right">Status</div>,
        cell: (info) => {
          const pol = info.row.original;
          return (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={(e) => handleToggle(e, pol)}
                title={pol.mandatory_invariant ? "Protected by mandatory invariant" : "Toggle policy state"}
                className={`h-6 px-2 text-[11px] font-medium rounded-control border inline-flex items-center gap-1 ${
                  pol.enabled
                    ? "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] dark:bg-[#052E16] dark:text-[#86EFAC] dark:border-[#14532D]"
                    : "bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                }`}
              >
                {pol.mandatory_invariant && <Lock className="h-2.5 w-2.5" />}
                {pol.enabled ? "Enabled" : "Disabled"}
              </button>
            </div>
          );
        },
      }),
    ],
    [selected]
  );

  const table = useReactTable({
    data: policies,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const policyHistory = selected ? history.filter((h) => h.policy_id === selected.policy_id) : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Policies"
        description={`Proposed BFSI demonstration pack v${data?.pack_version || "1.0.0"} (not official Yubi policy). Mandatory invariants cannot be disabled.`}
      />

      <div className="flex flex-wrap items-center gap-2.5 bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-[var(--vg-text-subtle)] absolute left-2.5 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search policy ID, name, or description..."
            className="w-full h-8 pl-8 pr-3 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category filter"
          className="h-8 px-2.5 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
        >
          <option value="all">All categories</option>
          <option value="authentication">Authentication</option>
          <option value="privacy">Privacy</option>
          <option value="consent">Consent</option>
          <option value="authorization">Authorization</option>
          <option value="financial_compliance">Financial compliance</option>
          <option value="conduct">Conduct</option>
          <option value="security">Security</option>
          <option value="safety_escalation">Safety escalation</option>
        </select>
      </div>

      {actionError && <ErrorBanner message={actionError} />}
      {error && <ErrorBanner message={(error as Error).message || "Failed to load policies"} onRetry={() => refetch()} />}
      {isLoading && <TableSkeleton rows={10} cols={6} />}

      {!isLoading && policies.length === 0 ? (
        <EmptyState title="No matching policies" description="Clear the search or category filter to view all rules." />
      ) : null}

      {!isLoading && policies.length > 0 && (
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="h-9">
                    {hg.headers.map((header) => (
                      <th key={header.id} className="px-3 font-semibold whitespace-nowrap">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-[var(--vg-border)]">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.original.policy_id}
                    onClick={() => openDetail(row.original)}
                    className="h-9 hover:bg-[var(--vg-surface-muted)]/70 cursor-pointer"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-3 whitespace-nowrap">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Policy Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40"
          onClick={() => setSelected(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Policy detail drawer"
        >
          <div
            className="w-full max-w-lg h-full bg-[var(--vg-surface)] border-l border-[var(--vg-border)] p-5 overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--vg-border)]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[14px] font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                    {selected.policy_id}
                  </span>
                  <SeverityBadge value={selected.severity} />
                  {selected.mandatory_invariant && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control text-[11px] bg-[var(--vg-surface-muted)] border border-[var(--vg-border)]">
                      <Lock className="h-3 w-3" /> Invariant Protected
                    </span>
                  )}
                </div>
                <h2 className="text-[15px] font-semibold mt-1">{selected.name}</h2>
                <p className="text-[12px] text-[var(--vg-text-muted)] mt-1">{selected.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close policy drawer"
                className="p-1 rounded-control text-[var(--vg-text-subtle)] hover:text-[var(--vg-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)]">
                  Policy Definition ({configFormat.toUpperCase()})
                </span>
                <div className="inline-flex rounded-control border border-[var(--vg-border)] p-0.5 bg-[var(--vg-bg)]">
                  {(["yaml", "json"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setConfigFormat(fmt)}
                      className={`px-2 py-0.5 text-[11px] uppercase rounded-[3px] font-mono ${
                        configFormat === fmt ? "bg-[#0F766E] text-white" : "text-[var(--vg-text-muted)]"
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
              <pre className="p-3 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] font-mono text-[11px] whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
                {configFormat === "yaml" ? toYamlString(selected) : JSON.stringify(selected, null, 2)}
              </pre>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleValidateSelected(selected)}
                className="h-8 px-3 text-[12px] font-medium rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] hover:bg-[var(--vg-surface-muted)]"
              >
                Validate Schema
              </button>
              {validationRes && (
                <div
                  className={`p-2.5 rounded-control border text-[12px] flex items-center gap-2 ${
                    validationRes.valid
                      ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#14532D] dark:bg-[#052E16] dark:text-[#86EFAC]"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{validationRes.valid ? "Valid policy configuration schema." : validationRes.errors.join("; ")}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)]">
                Version & Override History
              </div>
              {policyHistory.length === 0 ? (
                <p className="text-[12px] text-[var(--vg-text-muted)]">
                  Running baseline YAML pack v{selected.version} with zero runtime overrides.
                </p>
              ) : (
                <div className="space-y-1.5 text-[12px]">
                  {policyHistory.map((h, i) => (
                    <div key={i} className="p-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span>v{h.version} · {h.changed_by}</span>
                        <RelativeTime value={h.changed_at} className="text-[var(--vg-text-subtle)]" />
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[#0F766E] dark:text-[#2DD4BF]">
                        + {h.change_summary}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
