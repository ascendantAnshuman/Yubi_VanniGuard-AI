import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Play, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../services/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { CopyIdButton } from "../components/CopyIdButton";
import { RelativeTime } from "../components/RelativeTime";
import { DashboardSkeleton, EmptyState, ErrorBanner } from "../components/States";
import { useToast } from "../components/Toast";

const RISK_COLORS: Record<string, string> = {
  safe: "#15803D",
  low: "#475569",
  medium: "#B45309",
  high: "#C2410C",
  critical: "#B91C1C",
  review_required: "#4338CA",
};

export const OverviewDashboard: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [severityFilter, setSeverityFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [seeding, setSeeding] = useState(false);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["dashboard-summary", severityFilter, startDate, endDate],
    queryFn: () =>
      api.getDashboardSummary({
        severity: severityFilter,
        start_date: startDate ? `${startDate}T00:00:00Z` : undefined,
        end_date: endDate ? `${endDate}T23:59:59Z` : undefined,
      }),
  });

  const handleRunSample = async () => {
    setSeeding(true);
    try {
      const res = await api.simulateStream(25, 42);
      toast.success(`Audited ${res.count} synthetic sample calls.`);
      await queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    } catch (e: any) {
      toast.error(e.message || "Failed to run sample dataset");
    } finally {
      setSeeding(false);
    }
  };

  // Compute day-over-day delta ONLY when >= 2 days exist in real trend data
  const trends = data?.violation_trends || [];
  const hasPrevDay = trends.length >= 2;
  const lastDay = hasPrevDay ? trends[trends.length - 1] : null;
  const prevDay = hasPrevDay ? trends[trends.length - 2] : null;
  const totalDelta =
    lastDay && prevDay && prevDay.total > 0
      ? Math.round(((lastDay.total - prevDay.total) / prevDay.total) * 100)
      : null;

  const riskChartData = data
    ? Object.entries(data.risk_distribution).map(([name, value]) => ({
        name: name === "review_required" ? "review" : name.replace(/_/g, " "),
        fullName: name.replace(/_/g, " "),
        key: name,
        count: value,
      }))
    : [];

  const topPoliciesData = (data?.policy_breakdown || []).slice(0, 6).map((p) => ({
    label: `${p.policy_id}`,
    name: p.policy_name,
    count: p.count,
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Overview"
        description={
          data && data.critical_violations > 0
            ? `${data.critical_violations} critical finding${data.critical_violations === 1 ? "" : "s"} recorded across ${data.total_calls.toLocaleString()} audited calls.`
            : "Continuous compliance posture across audited voice agent calls."
        }
        actions={
          <>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Start date"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="End date"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            />
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              aria-label="Filter by risk severity"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            >
              <option value="all">All severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="safe">Safe</option>
              <option value="review_required">Review required</option>
            </select>
            <a
              href="/api/reports/export/csv"
              download="vaaniguard_audit_report.csv"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-medium rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)] hover:bg-[var(--vg-surface-muted)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </a>
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </>
        }
      />

      {error && <ErrorBanner message={(error as Error).message || "Failed to load overview"} onRetry={() => refetch()} />}
      {isLoading && <DashboardSkeleton />}

      {data && (
        <>
          {/* 6 Compact KPI Tiles */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Audited Calls</div>
              <div className="mt-1.5 text-[24px] leading-[30px] font-semibold tabular-nums">
                {data.total_calls.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--vg-text-subtle)] tabular-nums">
                {totalDelta !== null
                  ? `${totalDelta >= 0 ? "+" : ""}${totalDelta}% vs previous day`
                  : "Persisted audit store"}
              </div>
            </div>

            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Compliance Rate</div>
              <div className="mt-1.5 text-[24px] leading-[30px] font-semibold tabular-nums">
                {data.compliance_rate}%
              </div>
              <div className="mt-1 text-[11px] text-[var(--vg-text-subtle)]">Safe / total audited</div>
            </div>

            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5 border-t-2 border-t-[#15803D]">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Safe Calls</div>
              <div className="mt-1.5 text-[24px] leading-[30px] font-semibold tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                {data.safe_calls.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--vg-text-subtle)]">Zero policy breaches</div>
            </div>

            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5 border-t-2 border-t-[#B45309]">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Flagged Calls</div>
              <div className="mt-1.5 text-[24px] leading-[30px] font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                {data.flagged_calls.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--vg-text-subtle)]">Non-compliant outcome</div>
            </div>

            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5 border-t-2 border-t-[#B91C1C]">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Critical Findings</div>
              <div className="mt-1.5 text-[24px] leading-[30px] font-semibold tabular-nums text-[#B91C1C] dark:text-[#F87171]">
                {data.critical_violations.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--vg-text-subtle)]">Immediate review priority</div>
            </div>

            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5 border-t-2 border-t-[#4338CA]">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Review Required</div>
              <div className="mt-1.5 text-[24px] leading-[30px] font-semibold tabular-nums text-[#4338CA] dark:text-[#A5B4FC]">
                {data.pending_reviews.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--vg-text-subtle)]">Insufficient evidence / AI gap</div>
            </div>
          </div>

          {data.total_calls === 0 ? (
            <EmptyState
              title="No calls audited yet"
              description="No persisted conversation audits match the active filter. Run a 25-call synthetic sample batch or open the Conversation Auditor."
              action={
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRunSample}
                    disabled={seeding}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {seeding ? "Running sample..." : "Run sample dataset"}
                  </button>
                  <Link
                    to="/auditor"
                    className="inline-flex items-center h-8 px-3 text-[12px] font-medium rounded-control border border-[var(--vg-border)] hover:bg-[var(--vg-surface-muted)]"
                  >
                    Open Auditor
                  </Link>
                </div>
              }
            />
          ) : (
            <>
              {/* Row 1: Risk Distribution + Violations Over Time (Line) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-[14px] font-semibold">Risk Distribution</h2>
                    <span className="text-[12px] text-[var(--vg-text-subtle)] tabular-nums">
                      {data.total_calls} calls
                    </span>
                  </div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={riskChartData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--vg-border)" vertical={false} />
                        <XAxis dataKey="name" interval={0} tick={{ fontSize: 10, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--vg-surface)",
                            borderColor: "var(--vg-border)",
                            borderRadius: "4px",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                          {riskChartData.map((entry) => (
                            <Cell key={entry.key} fill={RISK_COLORS[entry.key] || "#0F766E"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-[14px] font-semibold">Violations Over Time</h2>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--vg-text-muted)]">
                      <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#15803D]" />Safe</span>
                      <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#B45309]" />Flagged</span>
                      <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#B91C1C]" />Critical</span>
                    </div>
                  </div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={trends} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--vg-border)" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--vg-surface)",
                            borderColor: "var(--vg-border)",
                            borderRadius: "4px",
                            fontSize: "12px",
                          }}
                        />
                        <Line type="monotone" dataKey="safe" stroke="#15803D" strokeWidth={1.75} dot={{ r: 2.5 }} isAnimationActive={false} name="Safe" />
                        <Line type="monotone" dataKey="flagged" stroke="#B45309" strokeWidth={1.75} dot={{ r: 2.5 }} isAnimationActive={false} name="Flagged" />
                        <Line type="monotone" dataKey="critical" stroke="#B91C1C" strokeWidth={1.75} dot={{ r: 2.5 }} isAnimationActive={false} name="Critical" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Row 2: Top Violated Policies (Horizontal Bar) + Throughput & Latency */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-[14px] font-semibold">Top Violated Policies</h2>
                    <Link to="/policies" className="text-[12px] font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline">
                      View policies
                    </Link>
                  </div>
                  {topPoliciesData.length === 0 ? (
                    <div className="py-10 text-center text-[13px] text-[var(--vg-text-muted)]">
                      No policy violations recorded in the selected window.
                    </div>
                  ) : (
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topPoliciesData} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--vg-border)" horizontal={false} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="label" width={68} tick={{ fontSize: 11, fontFamily: "JetBrains Mono, monospace", fill: "var(--vg-text-muted)" }} axisLine={false} tickLine={false} />
                          <Tooltip
                            formatter={(val: any, _name: any, props: any) => [`${val} violations`, props.payload.name]}
                            contentStyle={{
                              backgroundColor: "var(--vg-surface)",
                              borderColor: "var(--vg-border)",
                              borderRadius: "4px",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="count" fill="#0F766E" radius={[0, 3, 3, 0]} maxBarSize={20} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-[14px] font-semibold">Processing Engine Telemetry</h2>
                    <p className="text-[12px] text-[var(--vg-text-muted)] mt-0.5">Latency percentiles and worker pool</p>

                    <div className="mt-4 flex items-baseline justify-between border-b border-[var(--vg-border)] pb-3">
                      <span className="text-[12px] text-[var(--vg-text-muted)]">Live Throughput</span>
                      <span className="text-[20px] font-semibold font-mono tabular-nums">
                        {data.runtime_metrics?.throughput_calls_per_sec ?? 0}{" "}
                        <span className="text-[12px] font-normal text-[var(--vg-text-subtle)]">calls/s</span>
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {[
                        { label: "P50", value: data.p50_latency_ms },
                        { label: "P95", value: data.p95_latency_ms },
                        { label: "P99", value: data.p99_latency_ms },
                      ].map((m) => (
                        <div key={m.label} className="p-2 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]">
                          <div className="text-[11px] text-[var(--vg-text-subtle)]">{m.label}</div>
                          <div className="text-[14px] font-semibold font-mono tabular-nums mt-0.5">
                            {m.value} <span className="text-[11px] font-normal text-[var(--vg-text-subtle)]">ms</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--vg-border)] flex items-center justify-between text-[12px] text-[var(--vg-text-muted)] font-mono tabular-nums">
                    <span>
                      Queue {data.runtime_metrics?.queue_depth ?? 0}/{data.runtime_metrics?.queue_capacity ?? 2000}
                    </span>
                    <span>RSS {data.runtime_metrics?.memory_rss_mb ?? 0} MB</span>
                  </div>
                </div>
              </div>

              {/* Row 3: Recent Incidents Dense Table */}
              <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vg-border)]">
                  <h2 className="text-[14px] font-semibold">Recent Safety Incidents</h2>
                  <Link to="/incidents" className="text-[12px] font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline">
                    Open Incident Queue
                  </Link>
                </div>
                {data.recent_incidents.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-[var(--vg-text-muted)]">No open or recent incidents.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                        <tr className="h-9">
                          <th className="px-3 font-semibold">Incident ID</th>
                          <th className="px-3 font-semibold">Call ID</th>
                          <th className="px-3 font-semibold">Policy</th>
                          <th className="px-3 font-semibold">Severity</th>
                          <th className="px-3 font-semibold">Status</th>
                          <th className="px-3 font-semibold text-right">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--vg-border)]">
                        {data.recent_incidents.map((inc) => (
                          <tr key={inc.incident_id} className="h-9 hover:bg-[var(--vg-surface-muted)]/60">
                            <td className="px-3 font-mono font-medium whitespace-nowrap">{inc.incident_id}</td>
                            <td className="px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Link
                                  to={`/calls/${encodeURIComponent(inc.call_id)}`}
                                  className="font-mono font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                                >
                                  {inc.call_id}
                                </Link>
                                <CopyIdButton value={inc.call_id} label="Copy Call ID" />
                              </span>
                            </td>
                            <td className="px-3 max-w-xs truncate">
                              <span className="font-mono text-[var(--vg-text-subtle)] mr-1.5">{inc.policy_id}</span>
                              <span>{inc.policy_name}</span>
                            </td>
                            <td className="px-3 whitespace-nowrap">
                              <SeverityBadge value={inc.severity} />
                            </td>
                            <td className="px-3 whitespace-nowrap">
                              <SeverityBadge value={inc.status} />
                            </td>
                            <td className="px-3 text-right text-[var(--vg-text-muted)] whitespace-nowrap">
                              <RelativeTime value={inc.created_at} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
