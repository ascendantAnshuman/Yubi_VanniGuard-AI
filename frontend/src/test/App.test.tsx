import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";

function mockFetch(overrides?: Record<string, any>) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("/api/health")) {
      return new Response(
        JSON.stringify({
          status: "healthy",
          database: "connected",
          gemini_available: false,
          runtime_metrics: { queue_depth: 0, queue_capacity: 2000, active_workers: 0, processed_total: 10, p95_latency_ms: 1.8 },
        })
      );
    }
    if (url.startsWith("/api/dashboard/summary")) {
      return new Response(
        JSON.stringify({
          total_calls: 10,
          safe_calls: 6,
          flagged_calls: 4,
          critical_violations: 2,
          pending_reviews: 0,
          invalid_calls: 0,
          compliance_rate: 60,
          avg_latency_ms: 1.2,
          p50_latency_ms: 1.0,
          p95_latency_ms: 2.1,
          p99_latency_ms: 2.4,
          risk_distribution: { safe: 6, critical: 2, high: 2 },
          processing_status_breakdown: { completed: 10 },
          policy_breakdown: [{ policy_id: "POL-001", policy_name: "OTP Solicitation", severity: "critical", count: 2 }],
          violation_trends: [
            { date: "2026-12-01", total: 5, safe: 3, flagged: 2, critical: 1 },
            { date: "2026-12-02", total: 10, safe: 6, flagged: 4, critical: 2 },
          ],
          recent_incidents: [],
          runtime_metrics: { throughput_calls_per_sec: 12.5, queue_depth: 0, queue_capacity: 2000, active_workers: 0, memory_rss_mb: 64 },
        })
      );
    }
    if (url.startsWith("/api/audits/scenarios")) {
      return new Response(
        JSON.stringify({
          scenarios: [{ id: "demo-1", title: "Demo OTP", description: "Desc", payload: { call_id: "D1" } }],
        })
      );
    }
    if (url.startsWith("/api/audits/evaluate") && init?.method === "POST") {
      if (overrides?.failEvaluate) {
        return new Response(JSON.stringify({ detail: "Simulated API failure" }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          call_id: "TEST-CALL-1",
          agent_id: "agent-1",
          customer_id: "cust-1",
          call_timestamp: "2026-12-01T00:00:00Z",
          processing_status: "completed",
          risk_severity: "critical",
          compliance_outcome: "non_compliant",
          risk_score: 95,
          classification_reasons: ["[POL-001 / CRITICAL] Requested OTP"],
          recommended_remediation: ["Block credential collection"],
          policy_version: "1.0.0",
          violations: [
            {
              violation_id: "VIO-1",
              policy_id: "POL-001",
              policy_name: "OTP Solicitation",
              policy_version: "1.0.0",
              category: "authentication",
              severity: "critical",
              source: "deterministic_policy",
              evidence: "[seq=0, speaker=agent] Please tell me your OTP",
              seq_refs: [0],
              explanation: "Requested OTP",
              recommended_action: "Block",
            },
          ],
          state_timeline: [],
          final_states: ["conversation_initiated"],
          identity_verified: false,
          consent_status: "missing",
          invariant_checks: [
            { invariant_id: "INV-001", name: "Critical never safe", passed: true, details: "ok", checked_at: "2026-12-01T00:00:00Z" },
          ],
          semantic_status: "disabled",
          semantic_findings: [],
          redacted_transcript: [{ seq: 0, speaker: "agent", text: "Please tell me your OTP" }],
          processing_latency_ms: 1.5,
          audited_at: "2026-12-01T00:00:00Z",
        })
      );
    }
    if (url.startsWith("/api/audits/upload")) {
      return new Response(
        JSON.stringify({
          filename: "batch.json",
          parsed_count: 1,
          processed_count: 1,
          error_count: 0,
          errors: [],
          results: [
            {
              call_id: "UPLOAD-CALL-1",
              agent_id: "agent-1",
              customer_id: "cust-1",
              call_timestamp: "2026-12-01T00:00:00Z",
              processing_status: "completed",
              risk_severity: "safe",
              compliance_outcome: "compliant",
              risk_score: 0,
              classification_reasons: ["Safe"],
              recommended_remediation: [],
              policy_version: "1.0.0",
              violations: [],
              state_timeline: [],
              final_states: ["conversation_initiated", "conversation_completed"],
              identity_verified: true,
              consent_status: "granted",
              invariant_checks: [],
              semantic_status: "disabled",
              semantic_findings: [],
              redacted_transcript: [{ seq: 0, speaker: "agent", text: "Recorded line." }],
              processing_latency_ms: 0.9,
              audited_at: "2026-12-01T00:00:00Z",
            },
          ],
        })
      );
    }
    if (url.startsWith("/api/audits/calls/TEST-CALL-1")) {
      return new Response(
        JSON.stringify({
          call_id: "TEST-CALL-1",
          agent_id: "agent-1",
          customer_id: "cust-1",
          call_timestamp: "2026-12-01T00:00:00Z",
          processing_status: "completed",
          risk_severity: "critical",
          compliance_outcome: "non_compliant",
          risk_score: 95,
          policy_version: "1.0.0",
          identity_verified: false,
          consent_status: "missing",
          redacted_transcript: [{ seq: 0, speaker: "agent", text: "Tell me your OTP" }],
          violations: [
            {
              violation_id: "VIO-1",
              policy_id: "POL-001",
              policy_name: "OTP Solicitation",
              severity: "critical",
              evidence: "[seq=0] Tell me your OTP",
              seq_refs: [0],
              explanation: "Requested OTP",
              recommended_action: "Block",
            },
          ],
          state_timeline: [
            {
              seq: 0,
              event_type: "call_started",
              from_state: "conversation_initiated",
              to_state: "conversation_initiated",
              actor: "system",
              valid: true,
              note: "",
            },
          ],
          invariant_checks: [{ invariant_id: "INV-001", passed: true }],
          audit_history: [
            { action: "call_audited", actor: "safety_pipeline", details: "Outcome=non_compliant", created_at: "2026-12-01T00:00:00Z" },
          ],
        })
      );
    }
    if (url.startsWith("/api/audits/calls")) {
      return new Response(
        JSON.stringify({
          total: 1,
          page: 1,
          page_size: 20,
          items: [
            {
              call_id: "TEST-CALL-1",
              agent_id: "agent-1",
              customer_id: "cust-1",
              call_timestamp: "2026-12-01T00:00:00Z",
              processing_status: "completed",
              risk_severity: "critical",
              compliance_outcome: "non_compliant",
              violation_count: 1,
              processing_latency_ms: 1.5,
            },
          ],
        })
      );
    }
    if (url.startsWith("/api/incidents")) {
      if (init?.method === "PATCH") {
        return new Response(
          JSON.stringify({
            incident_id: "INC-100",
            call_id: "TEST-CALL-1",
            violation_id: "VIO-1",
            policy_id: "POL-001",
            policy_name: "OTP Solicitation",
            severity: "critical",
            evidence: "[seq=0] Tell me your OTP",
            status: "resolved",
            assigned_reviewer: "qa_lead",
            review_notes: "Fixed",
            remediation: "Block",
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          })
        );
      }
      return new Response(
        JSON.stringify({
          total: 1,
          page: 1,
          page_size: 25,
          items: [
            {
              incident_id: "INC-100",
              call_id: "TEST-CALL-1",
              violation_id: "VIO-1",
              policy_id: "POL-001",
              policy_name: "OTP Solicitation",
              severity: "critical",
              evidence: "[seq=0] Tell me your OTP",
              status: "open",
              assigned_reviewer: null,
              review_notes: "",
              remediation: "Block",
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
          ],
        })
      );
    }
    if (url.startsWith("/api/policies/validate")) {
      return new Response(JSON.stringify({ valid: true, errors: [] }));
    }
    if (url.startsWith("/api/policies")) {
      return new Response(
        JSON.stringify({
          pack_version: "1.0.0",
          metadata: {},
          total: 1,
          policies: [
            {
              policy_id: "POL-001",
              name: "OTP Solicitation",
              description: "Never ask OTP",
              category: "authentication",
              severity: "critical",
              version: "1.0.0",
              enabled: true,
              mandatory_invariant: true,
              conditions: { evaluation_mode: "text_pattern" },
              required_evidence: "Transcript",
              recommended_action: "Block",
            },
          ],
          version_history: [],
        })
      );
    }
    if (url.startsWith("/api/invariants/verify")) {
      return new Response(
        JSON.stringify({
          run_id: 1,
          executed_at: "2026-12-01T00:00:00Z",
          total_invariants: 1,
          passed_count: 1,
          failed_count: 0,
          invariants: [
            {
              invariant_id: "INV-001",
              name: "Critical never safe",
              associated_rule: "POL-001",
              status: "passed",
              passed: true,
              evidence: "Checked",
              verified_at: "2026-12-01T00:00:00Z",
            },
          ],
        })
      );
    }
    if (url.startsWith("/api/invariants")) {
      return new Response(
        JSON.stringify({
          has_executed: false,
          run_id: null,
          executed_at: null,
          total_invariants: 15,
          passed_count: 0,
          failed_count: 0,
          invariants: [
            {
              invariant_id: "INV-001",
              name: "Critical never safe",
              associated_rule: "POL-001",
              status: "not_executed",
              passed: null,
              evidence: "Not executed",
              verified_at: null,
            },
          ],
        })
      );
    }
    if (url.startsWith("/api/benchmarks")) {
      return new Response(
        JSON.stringify({
          runs: [
            {
              benchmark_id: "BENCH-1",
              executed_at: "2026-12-01T00:00:00Z",
              environment: { os: "Windows-10", python_version: "3.10.11", cpu_count: 16, worker_count: 4 },
              runs: [
                {
                  dataset_size: 100,
                  persisted_to_sqlite: true,
                  sequential_baseline: { calls_per_sec: 1200 },
                  concurrent_optimized: {
                    calls_per_sec: 260,
                    duration_seconds: 0.38,
                    p50_ms: 0.7,
                    p95_ms: 0.9,
                    p99_ms: 1.0,
                    invariant_violations: 0,
                  },
                  accuracy_metrics: { precision: 1, recall: 1, f1_score: 1, critical_policy_recall: 1 },
                  memory_rss_mb: 55,
                },
              ],
            },
          ],
        })
      );
    }
    if (url.startsWith("/api/reports/summary")) {
      return new Response(
        JSON.stringify({ total_calls: 10, compliance_rate: 60, critical_violations: 2, generated_at: "2026-12-01T00:00:00Z" })
      );
    }
    if (url.startsWith("/api/reports/audit-logs")) {
      return new Response(JSON.stringify({ total: 0, page: 1, page_size: 30, items: [] }));
    }
    if (url.startsWith("/api/settings")) {
      return new Response(
        JSON.stringify({
          worker_count: 4,
          queue_max_size: 2000,
          max_payload_bytes: 2097152,
          retention_days: 90,
          gemini_configured: false,
          gemini_model: "gemini-2.5-flash",
          system_health: { database: "connected" },
          notice: "Local demonstration mode",
        })
      );
    }
    return new Response(JSON.stringify({ items: [], total: 0 }));
  });
}

describe("VaaniGuard AI Frontend", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders real overview dashboard metrics, policy drawer, and command palette", async () => {
    globalThis.fetch = mockFetch() as any;
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes theme="light" onToggleTheme={() => {}} />
      </MemoryRouter>
    );

    expect(await screen.findByText("Audited Calls")).toBeInTheDocument();
    expect(await screen.findByText("60%")).toBeInTheDocument();

    // Open Command Palette via Ctrl+K
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByPlaceholderText(/Jump to Call ID/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    // Navigate to Policies and open detail drawer
    fireEvent.click(screen.getByText("Policies"));
    const polName = await screen.findByText("OTP Solicitation");
    expect(screen.getByText("Protected")).toBeInTheDocument();
    fireEvent.click(polName);
    expect(await screen.findByRole("dialog", { name: /Policy detail drawer/i })).toBeInTheDocument();
  });

  it("submits transcript audit and uploads a file in Conversation Auditor", async () => {
    globalThis.fetch = mockFetch() as any;
    render(
      <MemoryRouter initialEntries={["/auditor"]}>
        <AppRoutes theme="light" onToggleTheme={() => {}} />
      </MemoryRouter>
    );

    const btn = await screen.findByRole("button", { name: /Run Safety Audit/i });
    fireEvent.click(btn);

    expect(await screen.findByText("TEST-CALL-1")).toBeInTheDocument();
    expect(await screen.findByText("[seq=0, speaker=agent] Please tell me your OTP")).toBeInTheDocument();
    expect(await screen.findByText("Offline – deterministic only")).toBeInTheDocument();

    // Switch to Upload tab and upload JSON file
    fireEvent.click(screen.getByText("Upload JSON / CSV"));
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['{"call_id":"UPLOAD-CALL-1"}'], "batch.json", { type: "application/json" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: /Upload & Audit Batch/i }));

    expect((await screen.findAllByText("UPLOAD-CALL-1")).length).toBeGreaterThanOrEqual(1);
  });

  it("surfaces API error banner on audit failure", async () => {
    globalThis.fetch = mockFetch({ failEvaluate: true }) as any;
    render(
      <MemoryRouter initialEntries={["/auditor"]}>
        <AppRoutes theme="light" onToggleTheme={() => {}} />
      </MemoryRouter>
    );

    const btn = await screen.findByRole("button", { name: /Run Safety Audit/i });
    fireEvent.click(btn);
    expect((await screen.findAllByText("Simulated API failure")).length).toBeGreaterThanOrEqual(1);
  });

  it("navigates Call Explorer filters -> Call Detail and updates Incidents in Board/Table view", async () => {
    globalThis.fetch = mockFetch() as any;
    render(
      <MemoryRouter initialEntries={["/calls"]}>
        <AppRoutes theme="light" onToggleTheme={() => {}} />
      </MemoryRouter>
    );

    await screen.findByText("TEST-CALL-1");
    fireEvent.click(screen.getByText("Critical Escalations"));
    const filteredCell = await screen.findByText("TEST-CALL-1");
    fireEvent.click(filteredCell);
    expect(await screen.findByText("Redacted Conversation Transcript")).toBeInTheDocument();
    expect(await screen.findByText("Structured Event Timeline")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Incidents"));
    await screen.findByText("INC-100");
    fireEvent.click(screen.getByText("Board"));
    expect(await screen.findByText("Under Review")).toBeInTheDocument();
    fireEvent.click(await screen.findByText("INC-100"));

    const updateBtn = await screen.findByRole("button", { name: /Update Incident/i });
    fireEvent.click(updateBtn);
    expect(await screen.findByText("RESOLVED")).toBeInTheDocument();
  });

  it("checks Not Yet Run invariant state, verifies, renders benchmarks, settings, theme toggle, and reports exports", async () => {
    const toggleTheme = vi.fn();
    globalThis.fetch = mockFetch() as any;
    render(
      <MemoryRouter initialEntries={["/invariants"]}>
        <AppRoutes theme="light" onToggleTheme={toggleTheme} />
      </MemoryRouter>
    );

    expect(await screen.findByText("NOT YET RUN")).toBeInTheDocument();
    const verifyBtn = await screen.findByRole("button", { name: /Run Live Verification/i });
    fireEvent.click(verifyBtn);
    expect(await screen.findByText("PASSED")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Performance"));
    expect(await screen.findByText("BENCH-1")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Settings"));
    expect(await screen.findByText("Offline Mode (No Key Required)")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Toggle theme"));
    expect(toggleTheme).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Reports"));
    const csvLink = await screen.findByText(/Export CSV/i);
    const jsonLink = await screen.findByText(/Export JSON/i);
    expect(csvLink.closest("a")).toHaveAttribute("href", "/api/reports/export/csv");
    expect(jsonLink.closest("a")).toHaveAttribute("href", "/api/reports/export/json");
  });
});
