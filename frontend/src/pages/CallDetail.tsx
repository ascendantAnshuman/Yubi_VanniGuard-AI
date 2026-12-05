import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { api } from "../services/api";
import { SeverityBadge } from "../components/SeverityBadge";
import { CopyIdButton } from "../components/CopyIdButton";
import { RelativeTime } from "../components/RelativeTime";
import { DashboardSkeleton, ErrorBanner } from "../components/States";

export const CallDetail: React.FC = () => {
  const { callId } = useParams<{ callId: string }>();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["call-detail", callId],
    queryFn: () => api.getCallDetail(callId!),
    enabled: !!callId,
  });

  if (isLoading) return <DashboardSkeleton />;
  if (error) return <ErrorBanner message={(error as Error).message || "Call not found"} onRetry={() => refetch()} />;
  if (!data) return null;

  const flaggedSeqs = new Set<number>(
    (data.violations || []).flatMap((v: any) => v.seq_refs || [])
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--vg-border)]">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/calls"
            className="inline-flex items-center gap-1 h-8 px-2.5 text-[12px] font-medium rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)] hover:bg-[var(--vg-surface-muted)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Calls
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[18px] font-semibold font-mono truncate">{data.call_id}</h1>
              <CopyIdButton value={data.call_id} />
              <SeverityBadge value={data.risk_severity} />
              <SeverityBadge value={data.compliance_outcome} />
            </div>
            <div className="text-[12px] text-[var(--vg-text-muted)] mt-0.5 font-mono flex flex-wrap gap-x-3">
              <span>Agent: {data.agent_id}</span>
              <span>Customer: {data.customer_id}</span>
              <span>Policy v{data.policy_version}</span>
              <RelativeTime value={data.call_timestamp} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono tabular-nums">
          <span className="px-2 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]">
            Score {data.risk_score}/100
          </span>
          <span className="px-2 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]">
            ID Verified: {data.identity_verified ? "Yes" : "No"}
          </span>
          <span className="px-2 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-surface)]">
            Consent: {data.consent_status}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Chat-like Turns Transcript + Violations (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">Redacted Conversation Transcript</h2>
              <span className="text-[11px] font-mono text-[var(--vg-text-subtle)]">INV-013 Redacted</span>
            </div>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {(data.redacted_transcript || []).map((m: any) => {
                const isAgent = m.speaker === "agent";
                const isFlagged = flaggedSeqs.has(m.seq);
                return (
                  <div
                    key={m.seq}
                    className={`flex flex-col ${isAgent ? "items-start" : "items-end"}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-card px-3 py-2 border text-[13px] ${
                        isFlagged
                          ? "border-[#FECACA] bg-[#FEF2F2] dark:border-[#7F1D1D] dark:bg-[#450A0A]/60"
                          : isAgent
                          ? "border-[var(--vg-border)] bg-[var(--vg-bg)]"
                          : "border-[#99F6E4] bg-[#F0FDFA] dark:border-[#115E59] dark:bg-[#042F2E]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 text-[11px] mb-1">
                        <span className="font-semibold uppercase tracking-wide text-[var(--vg-text-muted)]">
                          {m.speaker}
                        </span>
                        <span className="font-mono text-[var(--vg-text-subtle)]">seq {m.seq}</span>
                      </div>
                      <p className="text-[var(--vg-text)] leading-[19px]">{m.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 space-y-3">
            <h2 className="text-[14px] font-semibold">Detected Violations ({(data.violations || []).length})</h2>
            {(data.violations || []).length === 0 ? (
              <div className="p-3 rounded-control border border-[#BBF7D0] bg-[#F0FDF4] dark:border-[#14532D] dark:bg-[#052E16] text-[12px] text-[#15803D] dark:text-[#86EFAC]">
                No policy violations detected on this conversation.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.violations.map((v: any) => (
                  <div key={v.violation_id} className="p-3 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] text-[12px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        <span className="font-mono text-[#0F766E] dark:text-[#2DD4BF] mr-1.5">{v.policy_id}</span>
                        {v.policy_name}
                      </span>
                      <SeverityBadge value={v.severity} />
                    </div>
                    <div className="p-2 rounded-control bg-[#FEF2F2] dark:bg-[#450A0A]/60 border border-[#FECACA] dark:border-[#7F1D1D] font-mono text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
                      {v.evidence}
                    </div>
                    <p className="text-[var(--vg-text-muted)]">{v.explanation}</p>
                    <p className="text-[var(--vg-text)]">
                      <strong>Remediation:</strong> {v.recommended_action}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Event Timeline + Invariants + Audit History (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
            <h2 className="text-[14px] font-semibold mb-3">Structured Event Timeline</h2>
            {(data.state_timeline || []).length === 0 ? (
              <p className="text-[12px] text-[var(--vg-text-muted)]">No structured FSM transitions recorded.</p>
            ) : (
              <ol className="relative border-l border-[var(--vg-border)] ml-2 space-y-3 text-[12px]">
                {data.state_timeline.map((t: any, idx: number) => (
                  <li key={idx} className="pl-4 relative">
                    <span
                      className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border border-[var(--vg-surface)] ${
                        t.valid ? "bg-[#0F766E]" : "bg-[#B91C1C]"
                      }`}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold">
                        seq {t.seq} · {t.event_type}
                      </span>
                      <SeverityBadge value={t.valid ? "passed" : "failed"} />
                    </div>
                    <div className="text-[11px] font-mono text-[var(--vg-text-muted)] mt-0.5">
                      {t.from_state} → {t.to_state} ({t.actor})
                    </div>
                    {t.note && <div className="text-[12px] text-[var(--vg-text-muted)] mt-0.5">{t.note}</div>}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
            <h2 className="text-[14px] font-semibold mb-2.5">Invariant Verification</h2>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {(data.invariant_checks || []).map((chk: any) => (
                <div
                  key={chk.invariant_id}
                  className="flex items-center justify-between px-2 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                >
                  <span className="font-mono font-medium">{chk.invariant_id}</span>
                  {chk.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-[#B91C1C] dark:text-[#F87171]" />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4">
            <h2 className="text-[14px] font-semibold mb-2.5">Audit History</h2>
            <div className="space-y-2 text-[12px]">
              {(data.audit_history || []).map((h: any, idx: number) => (
                <div key={idx} className="p-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]">
                  <div className="flex items-center justify-between font-medium">
                    <span className="font-mono">{h.action}</span>
                    <RelativeTime value={h.created_at} className="text-[11px] text-[var(--vg-text-subtle)]" />
                  </div>
                  <div className="text-[var(--vg-text-muted)] mt-0.5">{h.details}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
