import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, ShieldCheck } from "lucide-react";
import { api } from "../services/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { RelativeTime } from "../components/RelativeTime";
import { ErrorBanner, TableSkeleton } from "../components/States";
import { useToast } from "../components/Toast";

const LINKED_TESTS: Record<string, string> = {
  "INV-001": "test_inv_001_to_015_explicit_suite",
  "INV-002": "test_inv_001_to_015_explicit_suite",
  "INV-003": "test_concurrent_same_call_id_creates_single_record",
  "INV-004": "test_hypothesis_property_critical_never_safe_and_version_present",
  "INV-005": "test_risk_classifier_failed_semantic_review_when_requested",
  "INV-006": "test_risk_classifier_critical_precedence_over_safe_ai",
  "INV-007": "test_hypothesis_property_critical_never_safe_and_version_present",
  "INV-008": "test_concurrent_distinct_calls_and_job_recovery",
  "INV-009": "test_inv_001_to_015_explicit_suite",
  "INV-010": "test_consent_withdrawal_invalidates_subsequent_tool",
  "INV-011": "test_event_replay_and_out_of_order_detection",
  "INV-012": "test_hypothesis_property_critical_never_safe_and_version_present",
  "INV-013": "test_redaction_masks_pii_and_secrets",
  "INV-014": "test_concurrent_distinct_calls_and_job_recovery",
  "INV-015": "test_end_to_end_audit_incident_policy_and_export_flow",
};

export const InvariantCenter: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [running, setRunning] = React.useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["invariants-status"],
    queryFn: () => api.getInvariants(),
  });

  const handleVerify = async () => {
    setRunning(true);
    try {
      const res = await api.verifyInvariants();
      queryClient.setQueryData(["invariants-status"], { has_executed: true, ...res });
      toast.success(`Verified ${res.passed_count}/${res.total_invariants} invariants against persisted store.`);
    } catch (e: any) {
      toast.error(e.message || "Invariant verification failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invariant Center"
        description="Runtime and database verification of invariants INV-001 through INV-015. Never fabricates passing checks prior to execution."
        actions={
          <button
            onClick={handleVerify}
            disabled={running}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Verifying..." : "Run Live Verification"}
          </button>
        }
      />

      {error && <ErrorBanner message={(error as Error).message || "Failed to load invariants"} onRetry={() => refetch()} />}
      {isLoading && <TableSkeleton rows={10} cols={5} />}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Defined Invariants</div>
              <div className="mt-1 text-[22px] font-semibold tabular-nums">{data.total_invariants}</div>
            </div>
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Assertions Passed</div>
              <div className="mt-1 text-[22px] font-semibold tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                {data.has_executed ? data.passed_count : "—"}
              </div>
            </div>
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Assertions Failed</div>
              <div className="mt-1 text-[22px] font-semibold tabular-nums text-[#B91C1C] dark:text-[#F87171]">
                {data.has_executed ? data.failed_count : "—"}
              </div>
            </div>
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-3.5">
              <div className="text-[12px] text-[var(--vg-text-muted)]">Last Verified</div>
              <div className="mt-2 text-[13px] font-mono">
                {data.has_executed && data.executed_at ? <RelativeTime value={data.executed_at} /> : "Not yet run"}
              </div>
            </div>
          </div>

          <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border-b border-[var(--vg-border)]">
                  <tr className="h-9">
                    <th className="px-3 font-semibold">Invariant</th>
                    <th className="px-3 font-semibold">Guarantee</th>
                    <th className="px-3 font-semibold">Linked Test</th>
                    <th className="px-3 font-semibold">Status</th>
                    <th className="px-3 font-semibold">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--vg-border)]">
                  {data.invariants.map((inv) => (
                    <tr key={inv.invariant_id} className="h-9 hover:bg-[var(--vg-surface-muted)]/50">
                      <td className="px-3 font-mono font-semibold text-[#0F766E] dark:text-[#2DD4BF] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {inv.invariant_id}
                        </span>
                      </td>
                      <td className="px-3 font-medium">{inv.name}</td>
                      <td className="px-3 font-mono text-[11px] text-[var(--vg-text-muted)] whitespace-nowrap">
                        {LINKED_TESTS[inv.invariant_id] || inv.associated_rule}
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        <SeverityBadge value={inv.status} />
                      </td>
                      <td className="px-3 font-mono text-[11px] text-[var(--vg-text-muted)]">{inv.evidence}</td>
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
