import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { api } from "../services/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { CopyIdButton } from "../components/CopyIdButton";
import { RelativeTime } from "../components/RelativeTime";
import { EmptyState, ErrorBanner, TableSkeleton } from "../components/States";

interface CallRow {
  call_id: string;
  agent_id: string;
  customer_id: string;
  call_timestamp: string;
  processing_status: string;
  risk_severity: string;
  compliance_outcome: string;
  violation_count: number;
  processing_latency_ms: number;
}

const columnHelper = createColumnHelper<CallRow>();

const SAVED_VIEWS = [
  { id: "all", label: "All Calls", severity: "all", outcome: "all" },
  { id: "critical", label: "Critical Escalations", severity: "critical", outcome: "non_compliant" },
  { id: "review", label: "Needs Review", severity: "review_required", outcome: "review_required" },
  { id: "safe", label: "Compliant Baseline", severity: "safe", outcome: "compliant" },
];

export const CallExplorer: React.FC = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("all");
  const [outcome, setOutcome] = useState("all");
  const [activeView, setActiveView] = useState("all");
  const [sortBy, setSortBy] = useState("call_timestamp");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["calls-list", search, severity, outcome, sortBy, sortDir, page],
    queryFn: () =>
      api.listCalls({
        search,
        severity,
        outcome,
        sort_by: sortBy,
        sort_dir: sortDir,
        page,
        page_size: pageSize,
      }),
  });

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
    setPage(1);
  };

  const applyView = (view: (typeof SAVED_VIEWS)[number]) => {
    setActiveView(view.id);
    setSeverity(view.severity);
    setOutcome(view.outcome);
    setPage(1);
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor("call_id", {
        header: () => (
          <button onClick={() => toggleSort("call_id")} className="inline-flex items-center gap-1 font-semibold">
            Call ID <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => {
          const val = info.getValue();
          return (
            <span className="inline-flex items-center gap-1 font-mono font-medium text-[#0F766E] dark:text-[#2DD4BF]">
              <span>{val}</span>
              <CopyIdButton value={val} />
            </span>
          );
        },
      }),
      columnHelper.accessor("agent_id", {
        header: () => (
          <button onClick={() => toggleSort("agent_id")} className="inline-flex items-center gap-1 font-semibold">
            Agent ID <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => <span className="font-mono text-[var(--vg-text-muted)]">{info.getValue()}</span>,
      }),
      columnHelper.accessor("call_timestamp", {
        header: () => (
          <button onClick={() => toggleSort("call_timestamp")} className="inline-flex items-center gap-1 font-semibold">
            Timestamp <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => <RelativeTime value={info.getValue()} className="text-[var(--vg-text-muted)]" />,
      }),
      columnHelper.accessor("risk_severity", {
        header: () => (
          <button onClick={() => toggleSort("risk_severity")} className="inline-flex items-center gap-1 font-semibold">
            Severity <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => <SeverityBadge value={info.getValue()} />,
      }),
      columnHelper.accessor("compliance_outcome", {
        header: () => (
          <button onClick={() => toggleSort("compliance_outcome")} className="inline-flex items-center gap-1 font-semibold">
            Outcome <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => <SeverityBadge value={info.getValue()} />,
      }),
      columnHelper.accessor("violation_count", {
        header: () => (
          <button onClick={() => toggleSort("violation_count")} className="inline-flex items-center justify-end gap-1 w-full font-semibold">
            Violations <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => <div className="text-right font-mono font-semibold tabular-nums">{info.getValue()}</div>,
      }),
      columnHelper.accessor("processing_latency_ms", {
        header: () => (
          <button onClick={() => toggleSort("processing_latency_ms")} className="inline-flex items-center justify-end gap-1 w-full font-semibold">
            Latency <ArrowUpDown className="h-3 w-3 opacity-60" />
          </button>
        ),
        cell: (info) => (
          <div className="text-right font-mono tabular-nums text-[var(--vg-text-muted)]">
            {info.getValue()} <span className="text-[var(--vg-text-subtle)]">ms</span>
          </div>
        ),
      }),
    ],
    [sortBy, sortDir]
  );

  const items = data?.items || [];
  const total = data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Call Explorer"
        description="Search, sort, and filter audited voice sessions. Click any row to open full transcript and telemetry."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {SAVED_VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => applyView(v)}
                className={`h-7 px-2.5 text-[12px] font-medium rounded-control border transition-colors ${
                  activeView === v.id
                    ? "bg-[#0F766E] text-white border-[#0F766E]"
                    : "bg-[var(--vg-surface)] text-[var(--vg-text-muted)] border-[var(--vg-border)] hover:bg-[var(--vg-surface-muted)]"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-[var(--vg-text-subtle)] absolute left-2.5 top-2.5" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by Call ID, Agent ID, or Customer ID..."
            className="w-full h-8 pl-8 pr-3 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
          />
        </div>
        <select
          value={severity}
          onChange={(e) => {
            setSeverity(e.target.value);
            setActiveView("custom");
            setPage(1);
          }}
          aria-label="Severity filter"
          className="h-8 px-2.5 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
        >
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="safe">Safe</option>
          <option value="review_required">Review required</option>
        </select>
        <select
          value={outcome}
          onChange={(e) => {
            setOutcome(e.target.value);
            setActiveView("custom");
            setPage(1);
          }}
          aria-label="Outcome filter"
          className="h-8 px-2.5 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
        >
          <option value="all">All outcomes</option>
          <option value="compliant">Compliant</option>
          <option value="non_compliant">Non-compliant</option>
          <option value="review_required">Review required</option>
          <option value="invalid_input">Invalid input</option>
        </select>
      </div>

      {error && <ErrorBanner message={(error as Error).message || "Failed to load calls"} onRetry={() => refetch()} />}
      {isLoading && <TableSkeleton rows={10} cols={7} />}

      {!isLoading && items.length === 0 ? (
        <EmptyState
          title="No matching calls found"
          description="Adjust your search query or saved view filter, or run a sample audit in Conversation Auditor."
        />
      ) : null}

      {!isLoading && items.length > 0 && (
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="sticky top-0 z-10 bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="h-9">
                    {hg.headers.map((header) => (
                      <th key={header.id} className="px-3 whitespace-nowrap">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-[var(--vg-border)]">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.original.call_id}
                    onClick={() => navigate(`/calls/${encodeURIComponent(row.original.call_id)}`)}
                    className="h-9 hover:bg-[var(--vg-surface-muted)]/70 cursor-pointer transition-colors"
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

          <div className="flex items-center justify-between px-3.5 py-2 border-t border-[var(--vg-border)] text-[12px] text-[var(--vg-text-muted)]">
            <span className="tabular-nums">
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total.toLocaleString()}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Previous page"
                className="p-1 rounded-control border border-[var(--vg-border)] disabled:opacity-40 hover:bg-[var(--vg-surface-muted)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 font-mono tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
                className="p-1 rounded-control border border-[var(--vg-border)] disabled:opacity-40 hover:bg-[var(--vg-surface-muted)]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
