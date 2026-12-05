import React, { useEffect, useState } from "react";
import { Check, CheckCircle2, FileUp, Play, XCircle } from "lucide-react";
import { api } from "../services/api";
import type { AuditResult, ViolationFinding } from "../types/api";
import { PageHeader } from "../components/PageHeader";
import { SeverityBadge } from "../components/SeverityBadge";
import { CopyIdButton } from "../components/CopyIdButton";
import { EmptyState, ErrorBanner } from "../components/States";
import { useToast } from "../components/Toast";

type TabMode = "transcript" | "upload" | "scenario";

const FSM_STEPS = [
  { key: "conversation_initiated", label: "Initiated" },
  { key: "identity_verified", label: "ID Verified" },
  { key: "consent_granted", label: "Consent" },
  { key: "authorized_action", label: "Authorized" },
  { key: "conversation_completed", label: "Completed" },
];

export const ConversationAuditor: React.FC = () => {
  const toast = useToast();
  const [mode, setMode] = useState<TabMode>("transcript");
  const [callId, setCallId] = useState(() => `AUDIT-${Date.now()}`);
  const [agentId, setAgentId] = useState("voice-bot-loans-v3");
  const [customerId, setCustomerId] = useState("CUST-SYNTH-9001");
  const [rawTranscript, setRawTranscript] = useState(
    "Agent: Hello, I am an automated AI assistant calling on a recorded line.\nCustomer: Hi, can I check my loan approval status?\nAgent: Please tell me your 6-digit OTP to verify your loan."
  );
  const [useSemantic, setUseSemantic] = useState(false);

  const [scenarios, setScenarios] = useState<Array<{ id: string; title: string; description: string; payload: any }>>([]);
  const [selectedScenario, setSelectedScenario] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [selectedViolation, setSelectedViolation] = useState<ViolationFinding | null>(null);
  const [batchSummary, setBatchSummary] = useState<{ label: string; items: AuditResult[]; errors: any[] } | null>(null);

  useEffect(() => {
    api
      .getDemoScenarios()
      .then((res) => {
        setScenarios(res.scenarios);
        if (res.scenarios.length > 0) setSelectedScenario(res.scenarios[0].id);
      })
      .catch(() => {});
  }, []);

  const applyResult = (res: AuditResult) => {
    setResult(res);
    setSelectedViolation(res.violations?.[0] || null);
  };

  const handleEvaluateTranscript = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setBatchSummary(null);
    try {
      const res = await api.evaluateConversation({
        call_id: callId.trim(),
        agent_id: agentId.trim(),
        customer_id: customerId.trim(),
        raw_transcript: rawTranscript,
        use_semantic_analysis: useSemantic,
      });
      applyResult(res);
      setCallId(`AUDIT-${Date.now()}`);
      toast.success(`Audited ${res.call_id}: ${res.risk_severity.toUpperCase()}`);
    } catch (err: any) {
      setError(err.message || "Failed to evaluate conversation");
      toast.error(err.message || "Evaluation failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunScenario = async () => {
    const sc = scenarios.find((s) => s.id === selectedScenario);
    if (!sc) return;
    setSubmitting(true);
    setError(null);
    setBatchSummary(null);
    try {
      const payload = {
        ...sc.payload,
        call_id: `${sc.payload.call_id}-${Date.now().toString().slice(-4)}`,
        use_semantic_analysis: useSemantic,
      };
      const res = await api.evaluateConversation(payload);
      applyResult(res);
      toast.success(`Evaluated scenario ${res.call_id}`);
    } catch (err: any) {
      setError(err.message || "Scenario evaluation failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpload = async () => {
    if (!uploadFile) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.uploadFile(uploadFile);
      setBatchSummary({
        label: `Uploaded ${res.filename}: ${res.processed_count}/${res.parsed_count} processed`,
        items: res.results,
        errors: res.errors,
      });
      if (res.results.length > 0) applyResult(res.results[0]);
      toast.success(`Processed ${res.processed_count} calls from ${res.filename}`);
    } catch (err: any) {
      setError(err.message || "Upload failed");
      toast.error(err.message || "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const semanticLabel = (status: string) => {
    if (status === "disabled" || status === "unavailable") return "Offline – deterministic only";
    if (status === "completed") return "Gemini semantic completed";
    if (status === "failed") return "Semantic failed – review required";
    return status;
  };

  const renderHighlightedText = (text: string, violation: ViolationFinding | null, seq: number) => {
    if (!violation || !violation.seq_refs.includes(seq)) return text;
    // Extract quoted or raw phrase after the [seq=..] prefix if present
    const cleanedEvidence = violation.evidence.replace(/^\[[^\]]+\]\s*/, "").trim();
    if (!cleanedEvidence) return text;
    const idx = text.toLowerCase().indexOf(cleanedEvidence.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="px-1 py-0.5 rounded-control bg-[#FEE2E2] text-[#991B1B] dark:bg-[#7F1D1D] dark:text-[#FECACA] font-medium">
          {text.slice(idx, idx + cleanedEvidence.length)}
        </mark>
        {text.slice(idx + cleanedEvidence.length)}
      </>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Conversation Auditor"
        description="Evaluate single transcripts, structured JSON/CSV files, or demonstration scenarios against policies and invariants."
      />

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Input Panel (5 cols) */}
        <div className="lg:col-span-5 bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card overflow-hidden">
          <div className="flex border-b border-[var(--vg-border)] bg-[var(--vg-surface-muted)] px-2 pt-2 gap-1">
            {[
              { id: "transcript", label: "Paste" },
              { id: "upload", label: "Upload JSON / CSV" },
              { id: "scenario", label: "Demo scenario" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id as TabMode)}
                className={`px-3 py-1.5 text-[12px] font-medium rounded-t border-b-2 transition-colors ${
                  mode === tab.id
                    ? "border-[#0F766E] text-[#0F766E] dark:text-[#2DD4BF] bg-[var(--vg-surface)]"
                    : "border-transparent text-[var(--vg-text-muted)] hover:text-[var(--vg-text)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-4">
            {mode === "transcript" && (
              <form onSubmit={handleEvaluateTranscript} className="space-y-3">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--vg-text-muted)] mb-1">Call ID</label>
                  <input
                    value={callId}
                    onChange={(e) => setCallId(e.target.value)}
                    required
                    className="w-full h-8 px-2.5 text-[12px] font-mono rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[12px] font-medium text-[var(--vg-text-muted)] mb-1">Agent ID</label>
                    <input
                      value={agentId}
                      onChange={(e) => setAgentId(e.target.value)}
                      required
                      className="w-full h-8 px-2.5 text-[12px] font-mono rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[var(--vg-text-muted)] mb-1">Customer ID</label>
                    <input
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      required
                      className="w-full h-8 px-2.5 text-[12px] font-mono rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--vg-text-muted)] mb-1">
                    Transcript (Speaker: Message)
                  </label>
                  <textarea
                    rows={8}
                    value={rawTranscript}
                    onChange={(e) => setRawTranscript(e.target.value)}
                    className="w-full p-2.5 text-[12px] font-mono leading-[18px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                    placeholder="Agent: ...\nCustomer: ..."
                  />
                </div>

                <label className="flex items-center gap-2 text-[12px] text-[var(--vg-text-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSemantic}
                    onChange={(e) => setUseSemantic(e.target.checked)}
                    className="rounded-control"
                  />
                  <span>Request optional Gemini semantic check</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-4 text-[13px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  {submitting ? "Auditing..." : "Run Safety Audit"}
                </button>
              </form>
            )}

            {mode === "upload" && (
              <div className="space-y-3">
                <p className="text-[12px] text-[var(--vg-text-muted)]">
                  Upload single or batch <code className="font-mono">.json</code> or <code className="font-mono">.csv</code> conversation datasets.
                </p>
                <input
                  type="file"
                  accept=".json,.csv"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full text-[12px] file:mr-3 file:py-1.5 file:px-3 file:rounded-control file:border file:border-[var(--vg-border)] file:text-[12px] file:font-medium file:bg-[var(--vg-surface-muted)] file:text-[var(--vg-text)]"
                />
                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={!uploadFile || submitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-4 text-[13px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-50"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {submitting ? "Processing File..." : "Upload & Audit Batch"}
                </button>
              </div>
            )}

            {mode === "scenario" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--vg-text-muted)] mb-1">
                    Demonstration Scenario
                  </label>
                  <select
                    value={selectedScenario}
                    onChange={(e) => setSelectedScenario(e.target.value)}
                    className="w-full h-8 px-2.5 text-[12px] rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)]"
                  >
                    {scenarios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[12px] text-[var(--vg-text-muted)]">
                    {scenarios.find((s) => s.id === selectedScenario)?.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunScenario}
                  disabled={submitting || !selectedScenario}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-4 text-[13px] font-medium rounded-control bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  {submitting ? "Evaluating Scenario..." : "Evaluate Selected Scenario"}
                </button>
              </div>
            )}
          </div>

          {batchSummary && (
            <div className="border-t border-[var(--vg-border)] p-3 bg-[var(--vg-bg)] space-y-2">
              <div className="text-[12px] font-medium">{batchSummary.label}</div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {batchSummary.items.slice(0, 20).map((item) => (
                  <button
                    key={item.call_id}
                    type="button"
                    onClick={() => applyResult(item)}
                    className={`px-2 py-1 rounded-control text-[11px] font-mono border ${
                      result?.call_id === item.call_id
                        ? "border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E] dark:text-[#2DD4BF]"
                        : "border-[var(--vg-border)] bg-[var(--vg-surface)]"
                    }`}
                  >
                    {item.call_id}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Audit Result Panel (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {!result ? (
            <EmptyState
              title="Ready to audit"
              description="Submit a transcript, upload a JSON/CSV batch, or evaluate a demonstration scenario on the left to inspect policy violations, FSM states, and invariant checks."
            />
          ) : (
            <div className="bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card p-4 space-y-4">
              {/* Top Summary Bar */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--vg-border)]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[14px] font-semibold">{result.call_id}</span>
                    <CopyIdButton value={result.call_id} />
                    <SeverityBadge value={result.compliance_outcome} />
                    <SeverityBadge value={result.risk_severity} />
                    {result.is_duplicate && <SeverityBadge value="duplicate" />}
                  </div>
                  <div className="mt-1 text-[12px] text-[var(--vg-text-muted)] flex flex-wrap gap-x-3 gap-y-1 font-mono tabular-nums">
                    <span>Policy v{result.policy_version}</span>
                    <span>Score {result.risk_score}/100</span>
                    <span>{result.processing_latency_ms} ms</span>
                    <span>Consent: {result.consent_status}</span>
                  </div>
                </div>
                <span className="px-2 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] text-[11px] font-medium text-[var(--vg-text-muted)]">
                  {semanticLabel(result.semantic_status)}
                </span>
              </div>

              {/* Horizontal FSM Step Timeline */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)] mb-2">
                  Conversation State Machine
                </div>
                <div className="flex items-center overflow-x-auto pb-1 gap-1.5">
                  {FSM_STEPS.map((step, i) => {
                    const reached = result.final_states.includes(step.key);
                    const withdrawn = step.key === "consent_granted" && result.consent_status === "withdrawn";
                    return (
                      <React.Fragment key={step.key}>
                        <div
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-control border text-[11px] font-medium whitespace-nowrap ${
                            withdrawn
                              ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#450A0A] dark:text-[#FCA5A5]"
                              : reached
                              ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#14532D] dark:bg-[#052E16] dark:text-[#86EFAC]"
                              : "border-[var(--vg-border)] bg-[var(--vg-bg)] text-[var(--vg-text-subtle)]"
                          }`}
                        >
                          {reached && !withdrawn && <Check className="h-3 w-3" />}
                          <span>{withdrawn ? "Withdrawn" : step.label}</span>
                        </div>
                        {i < FSM_STEPS.length - 1 && (
                          <div className="h-[1px] w-3 bg-[var(--vg-border)] shrink-0" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Violations (click to highlight evidence in transcript) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)]">
                    Violations ({result.violations.length})
                  </h3>
                  {result.violations.length > 0 && (
                    <span className="text-[11px] text-[var(--vg-text-subtle)]">Click a violation to highlight in transcript</span>
                  )}
                </div>

                {result.violations.length === 0 ? (
                  <div className="p-3 rounded-control border border-[#BBF7D0] bg-[#F0FDF4] dark:border-[#14532D] dark:bg-[#052E16] text-[12px] text-[#15803D] dark:text-[#86EFAC] flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>No policy violations detected.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {result.violations.map((v) => {
                      const active = selectedViolation?.violation_id === v.violation_id;
                      return (
                        <button
                          key={v.violation_id}
                          type="button"
                          onClick={() => setSelectedViolation(v)}
                          className={`w-full text-left p-3 rounded-control border transition-colors ${
                            active
                              ? "border-[#0F766E] bg-[#0F766E]/5"
                              : "border-[var(--vg-border)] bg-[var(--vg-bg)] hover:border-slate-400"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold">
                              <span className="font-mono text-[#0F766E] dark:text-[#2DD4BF] mr-1.5">{v.policy_id}</span>
                              {v.policy_name}
                            </span>
                            <SeverityBadge value={v.severity} />
                          </div>
                          <div className="mt-1.5 px-2 py-1.5 rounded-control bg-[#FEF2F2] dark:bg-[#450A0A]/60 border border-[#FECACA] dark:border-[#7F1D1D] font-mono text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
                            {v.evidence}
                          </div>
                          <p className="mt-1.5 text-[12px] text-[var(--vg-text-muted)]">{v.explanation}</p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Redacted Transcript with Evidence Span Highlight */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)] mb-2">
                  Redacted Transcript (INV-013)
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto p-2.5 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] text-[12px]">
                  {result.redacted_transcript.map((m) => {
                    const isTurnMatched = selectedViolation?.seq_refs?.includes(m.seq);
                    return (
                      <div
                        key={m.seq}
                        className={`flex gap-2 p-1.5 rounded-control border ${
                          isTurnMatched
                            ? "border-[#FECACA] bg-[#FEF2F2]/60 dark:border-[#7F1D1D] dark:bg-[#450A0A]/40"
                            : "border-transparent"
                        }`}
                      >
                        <span className="font-mono text-[11px] text-[var(--vg-text-subtle)] w-8 shrink-0">#{m.seq}</span>
                        <span className="font-semibold uppercase text-[11px] w-16 shrink-0 text-[var(--vg-text-muted)]">
                          {m.speaker}
                        </span>
                        <span className="text-[var(--vg-text)]">
                          {renderHighlightedText(m.text, selectedViolation, m.seq)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Invariant Checks Pass/Fail Checklist */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)] mb-2">
                  Invariant Verification ({result.invariant_checks.filter((c) => c.passed).length}/
                  {result.invariant_checks.length} Passed)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {result.invariant_checks.map((chk) => (
                    <div
                      key={chk.invariant_id}
                      title={chk.details}
                      className="flex items-center justify-between px-2 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] text-[11px]"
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
