import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../services/api";
import { PageHeader } from "../components/PageHeader";
import { RelativeTime } from "../components/RelativeTime";
import { DashboardSkeleton, EmptyState, ErrorBanner } from "../components/States";
import { useToast } from "../components/Toast";

export const BenchmarksPage: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [datasetSize, setDatasetSize] = useState(200);
  const [workers, setWorkers] = useState(4);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["benchmarks-list"],
    queryFn: () => api.listBenchmarks(),
  });

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await api.runLiveBenchmark(datasetSize, workers);
      toast.success(`Benchmark ${res.benchmark_id} completed (${datasetSize} calls).`);
      await queryClient.invalidateQueries({ queryKey: ["benchmarks-list"] });
    } catch (e: any) {
      toast.error(e.message || "Benchmark execution failed");
    } finally {
      setRunning(false);
    }
  };

  const runs = data?.runs || [];
  const latest = runs[0];

  const throughputData =
    latest?.runs?.map((r: any) => ({
      size: `${r.dataset_size.toLocaleString()}`,
      Sequential: r.sequential_baseline?.calls_per_sec ?? 0,
      Concurrent: r.concurrent_optimized?.calls_per_sec ?? 0,
    })) || [];

  const latencyData =
    latest?.runs?.map((r: any) => ({
      size: `${r.dataset_size.toLocaleString()}`,
      P50: r.concurrent_optimized?.p50_ms ?? 0,
      P95: r.concurrent_optimized?.p95_ms ?? 0,
      P99: r.concurrent_optimized?.p99_ms ?? 0,
    })) || [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Performance"
        description="Measured throughput, latency percentiles, sequential vs concurrent baselines, and ground-truth detection metrics."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={datasetSize}
              onChange={(e) => setDatasetSize(Number(e.target.value))}
              aria-label="Dataset size"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            >
              <option value={100}>100 calls</option>
              <option value={200}>200 calls</option>
              <option value={500}>500 calls</option>
              <option value={1000}>1,000 calls</option>
            </select>
            <select
              value={workers}
              onChange={(e) => setWorkers(Number(e.target.value))}
              aria-label="Worker count"
              className="h-8 px-2 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            >
              <option value={2}>2 workers</option>
              <option value={4}>4 workers</option>
              <option value={8}>8 workers</option>
            </select>
            <button
              onClick={handleRun}
              disabled={running}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Running..." : "Run Live Benchmark"}
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={(error as Error).message || "Failed to load benchmarks"} onRetry={() => refetch()} />}
      {isLoading && <DashboardSkeleton />}

      {!isLoading && !latest ? (
        <EmptyState
          title="No benchmark results recorded"
          description="Trigger a live benchmark above to measure calls/sec, P50/P95/P99 latency, and precision/recall."
        />
      ) : null}

      {latest && (
        <>
          {/* Environment Card */}
          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5 grid grid-cols-2 lg:grid-cols-5 gap-3 text-[12px]">
            <div>
              <div className="text-[11px] text-[var(--vg-text-subtle)]">Benchmark ID</div>
              <div className="font-mono font-semibold mt-0.5">{latest.benchmark_id}</div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--vg-text-subtle)]">OS / Runtime</div>
              <div className="font-mono mt-0.5 truncate">{latest.environment?.os} · Py {latest.environment?.python_version}</div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--vg-text-subtle)]">Hardware & Workers</div>
              <div className="font-mono mt-0.5 tabular-nums">
                {latest.environment?.cpu_count} CPUs · {latest.environment?.worker_count} workers
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--vg-text-subtle)]">Target (10× Burst)</div>
              <div className="font-mono mt-0.5 tabular-nums">1.16 avg / 11.6 cps</div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--vg-text-subtle)]">Executed</div>
              <div className="font-mono mt-0.5">
                <RelativeTime value={latest.executed_at} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
              <h2 className="text-[14px] font-semibold mb-3">Throughput: Sequential vs Concurrent (calls/s)</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={throughputData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--vg-border)" vertical={false} />
                    <XAxis dataKey="size" tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--vg-surface)", borderColor: "var(--vg-border)", borderRadius: "4px", fontSize: "12px" }} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="Sequential" fill="#64748B" radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                    <Bar dataKey="Concurrent" fill="#0F766E" radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
              <h2 className="text-[14px] font-semibold mb-3">Latency Percentiles (ms)</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={latencyData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--vg-border)" vertical={false} />
                    <XAxis dataKey="size" tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--vg-text-subtle)" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--vg-surface)", borderColor: "var(--vg-border)", borderRadius: "4px", fontSize: "12px" }} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Line type="monotone" dataKey="P50" stroke="#0F766E" strokeWidth={1.75} dot={{ r: 2.5 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="P95" stroke="#B45309" strokeWidth={1.75} dot={{ r: 2.5 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="P99" stroke="#B91C1C" strokeWidth={1.75} dot={{ r: 2.5 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                  <tr className="h-9">
                    <th className="px-3 font-semibold">Dataset</th>
                    <th className="px-3 font-semibold">Mode</th>
                    <th className="px-3 font-semibold text-right">Concurrent</th>
                    <th className="px-3 font-semibold text-right">Duration</th>
                    <th className="px-3 font-semibold text-right">P50 / P95 / P99</th>
                    <th className="px-3 font-semibold text-right">F1 / Crit Recall</th>
                    <th className="px-3 font-semibold text-right">RSS</th>
                    <th className="px-3 font-semibold text-right">Inv Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--vg-border)]">
                  {(latest.runs || []).map((r: any, idx: number) => (
                    <tr key={idx} className="h-9">
                      <td className="px-3 font-mono font-semibold tabular-nums">{r.dataset_size.toLocaleString()}</td>
                      <td className="px-3 font-mono text-[11px] text-[var(--vg-text-muted)]">
                        {r.persisted_to_sqlite ? "SQLite WAL" : "In-Memory"}
                      </td>
                      <td className="px-3 text-right font-mono font-semibold text-[#0F766E] dark:text-[#2DD4BF] tabular-nums">
                        {r.concurrent_optimized?.calls_per_sec}{" "}
                        <span className="font-normal text-[var(--vg-text-subtle)]">calls/s</span>
                      </td>
                      <td className="px-3 text-right font-mono tabular-nums">
                        {r.concurrent_optimized?.duration_seconds} <span className="text-[var(--vg-text-subtle)]">s</span>
                      </td>
                      <td className="px-3 text-right font-mono tabular-nums">
                        {r.concurrent_optimized?.p50_ms} / {r.concurrent_optimized?.p95_ms} / {r.concurrent_optimized?.p99_ms}{" "}
                        <span className="text-[var(--vg-text-subtle)]">ms</span>
                      </td>
                      <td className="px-3 text-right font-mono tabular-nums">
                        {r.accuracy_metrics?.f1_score} /{" "}
                        <span className="font-semibold text-[#15803D] dark:text-[#4ADE80]">
                          {r.accuracy_metrics?.critical_policy_recall}
                        </span>
                      </td>
                      <td className="px-3 text-right font-mono tabular-nums">
                        {r.memory_rss_mb} <span className="text-[var(--vg-text-subtle)]">MB</span>
                      </td>
                      <td className="px-3 text-right font-mono tabular-nums">
                        {r.concurrent_optimized?.invariant_violations}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
