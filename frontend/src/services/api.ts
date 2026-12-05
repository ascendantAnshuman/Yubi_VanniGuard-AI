import type {
  AuditResult,
  DashboardSummary,
  IncidentItem,
  IncidentStatus,
  InvariantStatusResponse,
  PolicyItem,
  RiskSeverity,
} from "../types/api";

const BASE = "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) msg = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<{ status: string; database: string; gemini_available: boolean; runtime_metrics: any }>("/api/health"),
  getSettings: () => request<any>("/api/settings"),

  getDashboardSummary: (params?: { start_date?: string; end_date?: string; severity?: string }) => {
    const qs = new URLSearchParams();
    if (params?.start_date) qs.set("start_date", params.start_date);
    if (params?.end_date) qs.set("end_date", params.end_date);
    if (params?.severity && params.severity !== "all") qs.set("severity", params.severity);
    const qStr = qs.toString();
    return request<DashboardSummary>(`/api/dashboard/summary${qStr ? `?${qStr}` : ""}`);
  },

  getDemoScenarios: () => request<{ scenarios: Array<{ id: string; title: string; description: string; payload: any }> }>("/api/audits/scenarios"),

  evaluateConversation: (payload: any) =>
    request<AuditResult>("/api/audits/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  uploadFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{
      filename: string;
      parsed_count: number;
      processed_count: number;
      error_count: number;
      errors: Array<{ index: number; call_id: string | null; error: string }>;
      results: AuditResult[];
    }>("/api/audits/upload", { method: "POST", body: form });
  },

  simulateStream: (count = 12, seed = 42) =>
    request<{ stream_batch_id: string; count: number; results: AuditResult[] }>("/api/audits/simulate-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count, seed, include_adversarial: true }),
    }),

  listCalls: (params: {
    search?: string;
    severity?: string;
    outcome?: string;
    sort_by?: string;
    sort_dir?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") qs.set(k, String(v));
    });
    return request<{ total: number; page: number; page_size: number; items: any[] }>(`/api/audits/calls?${qs.toString()}`);
  },

  getCallDetail: (callId: string) => request<any>(`/api/audits/calls/${encodeURIComponent(callId)}`),

  listIncidents: (params: { status?: string; severity?: string; search?: string; page?: number }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") qs.set(k, String(v));
    });
    return request<{ total: number; page: number; page_size: number; items: IncidentItem[] }>(`/api/incidents?${qs.toString()}`);
  },

  updateIncident: (
    incidentId: string,
    payload: { status?: IncidentStatus; assigned_reviewer?: string; review_notes?: string; remediation?: string }
  ) =>
    request<IncidentItem>(`/api/incidents/${encodeURIComponent(incidentId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  listPolicies: (params?: { search?: string; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.category && params.category !== "all") qs.set("category", params.category);
    const qStr = qs.toString();
    return request<{ pack_version: string; metadata: any; total: number; policies: PolicyItem[]; version_history: any[] }>(
      `/api/policies${qStr ? `?${qStr}` : ""}`
    );
  },

  updatePolicy: (policyId: string, payload: { enabled?: boolean; severity?: RiskSeverity }) =>
    request<PolicyItem>(`/api/policies/${encodeURIComponent(policyId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  validatePolicy: (payload: any) =>
    request<{ valid: boolean; errors: string[] }>("/api/policies/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getInvariants: () => request<InvariantStatusResponse>("/api/invariants"),
  verifyInvariants: () => request<any>("/api/invariants/verify", { method: "POST" }),

  listBenchmarks: () => request<{ runs: any[] }>("/api/benchmarks"),
  runLiveBenchmark: (dataset_size = 100, worker_count = 4) =>
    request<any>("/api/benchmarks/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataset_size, worker_count }),
    }),

  getReportSummary: () => request<any>("/api/reports/summary"),
  getAuditLogs: (page = 1) => request<{ total: number; page: number; page_size: number; items: any[] }>(`/api/reports/audit-logs?page=${page}`),
};
