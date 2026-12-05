import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Radio } from "lucide-react";
import { api } from "../services/api";
import type { AuditResult } from "../types/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { CopyIdButton } from "../components/CopyIdButton";
import { EmptyState, ErrorBanner } from "../components/States";
import { useToast } from "../components/Toast";

export const LiveStreamPage: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [batchSize, setBatchSize] = useState(12);
  const [seed, setSeed] = useState(42);
  const [includeAdversarial, setIncludeAdversarial] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [streamEvents, setStreamEvents] = useState<AuditResult[]>([]);
  const [batchInfo, setBatchInfo] = useState<{ id: string; count: number; elapsedMs: number } | null>(null);

  const { data: health } = useQuery({
    queryKey: ["health-live"],
    queryFn: () => api.getHealth(),
    refetchInterval: 5000,
  });

  const handleRunStream = async () => {
    setStreaming(true);
    setError(null);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/audits/simulate-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: batchSize, seed, include_adversarial: includeAdversarial }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Stream request failed (${res.status})`);
      }
      const data = await res.json();
      const elapsedMs = Math.round(performance.now() - t0);
      setStreamEvents(data.results || []);
      setBatchInfo({ id: data.stream_batch_id, count: data.count, elapsedMs });
      toast.success(`Streamed and audited ${data.count} calls in ${elapsedMs} ms.`);
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      queryClient.invalidateQueries({ queryKey: ["calls-list"] });
    } catch (e: any) {
      setError(e.message || "Stream simulation failed");
      toast.error(e.message || "Stream simulation failed");
    } finally {
      setStreaming(false);
    }
  };

  const rm = health?.runtime_metrics;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Live Stream"
        description="Simulate concurrent voice agent telemetry batches through the bounded worker queue and inspect real-time outcomes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--vg-text-muted)] mr-1">
              <input
                type="checkbox"
                checked={includeAdversarial}
                onChange={(e) => setIncludeAdversarial(e.target.checked)}
                className="rounded-control"
              />
              Include adversarial
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value))}
              aria-label="Stream batch size"
              className="h-8 w-20 px-2 text-[12px] font-mono rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            />
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
              aria-label="Random seed"
              className="h-8 w-20 px-2 text-[12px] font-mono rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]"
            />
            <button
              onClick={handleRunStream}
              disabled={streaming}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {streaming ? "Streaming..." : "Dispatch Stream Batch"}
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={handleRunStream} />}

      {/* Worker & Queue Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
          <div className="text-[12px] text-[var(--vg-text-muted)]">Queue Depth</div>
          <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums">
            {rm?.queue_depth ?? 0}{" "}
            <span className="text-[12px] font-normal text-[var(--vg-text-subtle)]">/ {rm?.queue_capacity ?? 2000}</span>
          </div>
        </div>
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
          <div className="text-[12px] text-[var(--vg-text-muted)]">Active Workers</div>
          <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums">{rm?.active_workers ?? 0}</div>
        </div>
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
          <div className="text-[12px] text-[var(--vg-text-muted)]">Processed This Session</div>
          <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums">{rm?.processed_total ?? 0}</div>
        </div>
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
          <div className="text-[12px] text-[var(--vg-text-muted)]">P95 Processing Latency</div>
          <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums">
            {rm?.p95_latency_ms ?? 0}{" "}
            <span className="text-[12px] font-normal text-[var(--vg-text-subtle)]">ms</span>
          </div>
        </div>
      </div>

      {batchInfo && (
        <div className="px-3.5 py-2 rounded-card border border-[var(--vg-border)] bg-[var(--vg-surface)] text-[12px] flex flex-wrap items-center justify-between gap-2">
          <span>
            Batch <strong className="font-mono">{batchInfo.id}</strong> completed{" "}
            <strong className="tabular-nums">{batchInfo.count}</strong> concurrent audits.
          </span>
          <span className="font-mono text-[var(--vg-text-muted)] tabular-nums">{batchInfo.elapsedMs} ms end-to-end</span>
        </div>
      )}

      {streamEvents.length === 0 ? (
        <EmptyState
          title="No stream dispatched in this view"
          description="Dispatch a synthetic voice stream batch above to observe concurrent worker processing and violation detection."
          action={
            <button
              onClick={handleRunStream}
              disabled={streaming}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E]"
            >
              <Radio className="h-3.5 w-3.5" />
              Dispatch 12 Sample Calls
            </button>
          }
        />
      ) : (
        <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                <tr className="h-9">
                  <th className="px-3 font-semibold">Call ID</th>
                  <th className="px-3 font-semibold">Agent</th>
                  <th className="px-3 font-semibold">Outcome</th>
                  <th className="px-3 font-semibold">Risk</th>
                  <th className="px-3 font-semibold">Policies Flagged</th>
                  <th className="px-3 font-semibold text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--vg-border)]">
                {streamEvents.map((ev) => (
                  <tr key={ev.call_id} className="h-9 hover:bg-[var(--vg-surface-muted)]/60">
                    <td className="px-3 font-mono font-medium whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Link
                          to={`/calls/${encodeURIComponent(ev.call_id)}`}
                          className="text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                        >
                          {ev.call_id}
                        </Link>
                        <CopyIdButton value={ev.call_id} />
                      </span>
                    </td>
                    <td className="px-3 font-mono text-[var(--vg-text-muted)] whitespace-nowrap">{ev.agent_id}</td>
                    <td className="px-3 whitespace-nowrap">
                      <SeverityBadge value={ev.compliance_outcome} />
                    </td>
                    <td className="px-3 whitespace-nowrap">
                      <SeverityBadge value={ev.risk_severity} />
                    </td>
                    <td className="px-3 font-mono text-[11px] text-[var(--vg-text-muted)]">
                      {ev.violations.length === 0 ? "—" : ev.violations.map((v) => v.policy_id).join(", ")}
                    </td>
                    <td className="px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {ev.processing_latency_ms} <span className="text-[var(--vg-text-subtle)]">ms</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
