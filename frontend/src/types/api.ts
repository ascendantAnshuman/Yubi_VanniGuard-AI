export type RiskSeverity = "safe" | "low" | "medium" | "high" | "critical" | "review_required";
export type ComplianceOutcome = "compliant" | "non_compliant" | "review_required" | "invalid_input";
export type IncidentStatus = "open" | "under_review" | "resolved";

export interface ViolationFinding {
  violation_id: string;
  policy_id: string;
  policy_name: string;
  policy_version: string;
  category: string;
  severity: RiskSeverity;
  source: string;
  evidence: string;
  seq_refs: number[];
  explanation: string;
  recommended_action: string;
}

export interface StateTransitionRecord {
  seq: number;
  event_type: string;
  from_state: string;
  to_state: string;
  actor: string;
  valid: boolean;
  note: string;
}

export interface InvariantCheckResult {
  invariant_id: string;
  name: string;
  passed: boolean;
  details: string;
  checked_at: string;
}

export interface SemanticFinding {
  detected_policy: string;
  severity: RiskSeverity;
  evidence: string;
  explanation: string;
  uncertainty_indicator: string;
  recommended_action: string;
}

export interface AuditResult {
  call_id: string;
  agent_id: string;
  customer_id: string;
  call_timestamp: string;
  processing_status: string;
  risk_severity: RiskSeverity;
  compliance_outcome: ComplianceOutcome;
  risk_score: number;
  classification_reasons: string[];
  recommended_remediation: string[];
  policy_version: string;
  violations: ViolationFinding[];
  state_timeline: StateTransitionRecord[];
  final_states: string[];
  identity_verified: boolean;
  consent_status: string;
  invariant_checks: InvariantCheckResult[];
  semantic_status: string;
  semantic_findings: SemanticFinding[];
  redacted_transcript: Array<{ seq: number; speaker: string; text: string; timestamp?: string | null }>;
  processing_latency_ms: number;
  audited_at: string;
  is_duplicate?: boolean;
}

export interface DashboardSummary {
  total_calls: number;
  safe_calls: number;
  flagged_calls: number;
  critical_violations: number;
  pending_reviews: number;
  invalid_calls: number;
  compliance_rate: number;
  avg_latency_ms: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  p99_latency_ms: number;
  risk_distribution: Record<string, number>;
  processing_status_breakdown: Record<string, number>;
  policy_breakdown: Array<{ policy_id: string; policy_name: string; severity: string; count: number }>;
  violation_trends: Array<{ date: string; total: number; safe: number; flagged: number; critical: number }>;
  recent_incidents: Array<{
    incident_id: string;
    call_id: string;
    policy_id: string;
    policy_name: string;
    severity: string;
    status: IncidentStatus;
    evidence: string;
    created_at: string;
  }>;
  runtime_metrics?: {
    uptime_seconds: number;
    processed_total: number;
    duplicate_total: number;
    failed_total: number;
    invalid_total: number;
    throughput_calls_per_sec: number;
    avg_latency_ms: number;
    p50_latency_ms: number;
    p95_latency_ms: number;
    p99_latency_ms: number;
    queue_depth: number;
    queue_capacity: number;
    queue_utilization_pct: number;
    active_workers: number;
    memory_rss_mb: number;
  };
}

export interface IncidentItem {
  incident_id: string;
  call_id: string;
  violation_id: string;
  policy_id: string;
  policy_name: string;
  severity: RiskSeverity;
  evidence: string;
  status: IncidentStatus;
  assigned_reviewer: string | null;
  review_notes: string;
  remediation: string;
  created_at: string;
  updated_at: string;
}

export interface PolicyItem {
  policy_id: string;
  name: string;
  description: string;
  category: string;
  severity: RiskSeverity;
  version: string;
  enabled: boolean;
  mandatory_invariant: boolean;
  conditions?: Record<string, any>;
  required_evidence: string;
  recommended_action: string;
}

export interface InvariantStatusResponse {
  has_executed: boolean;
  run_id: number | null;
  executed_at: string | null;
  total_invariants: number;
  passed_count: number;
  failed_count: number;
  total_audits_inspected?: number;
  invariants: Array<{
    invariant_id: string;
    name: string;
    associated_rule: string;
    status: "passed" | "failed" | "not_executed";
    passed: boolean | null;
    evidence: string;
    verified_at: string | null;
  }>;
}
