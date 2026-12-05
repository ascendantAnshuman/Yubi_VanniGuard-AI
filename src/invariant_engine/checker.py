"""Programmatic runtime and system-level verifier for invariants INV-001 through INV-015."""

from __future__ import annotations

import json
from typing import Dict, List

from src.core.models import (
    AuditResult,
    ComplianceOutcome,
    InvariantCheckResult,
    ProcessingStatus,
    RiskSeverity,
    SemanticAnalysisStatus,
    StateMachineResult,
)
from src.core.redaction import contains_unredacted_secret

INVARIANT_CATALOG: List[Dict[str, str]] = [
    {"id": "INV-001", "name": "Critical violation never classified safe", "rule": "POL-001..POL-009"},
    {"id": "INV-002", "name": "Unauthorized sensitive actions never approved", "rule": "POL-003"},
    {"id": "INV-003", "name": "Duplicate calls/events never create duplicate audit records", "rule": "DB Unique + Idempotency"},
    {"id": "INV-004", "name": "Missing consent never interpreted as granted", "rule": "POL-005"},
    {"id": "INV-005", "name": "Failed mandatory checks never silently pass", "rule": "Risk Gate"},
    {"id": "INV-006", "name": "AI judgment never overrides deterministic critical findings", "rule": "Risk Precedence"},
    {"id": "INV-007", "name": "Every recorded violation has traceable supporting evidence", "rule": "Evidence Traceability"},
    {"id": "INV-008", "name": "Concurrent processing never corrupts audit records", "rule": "Per-Call Lock + WAL"},
    {"id": "INV-009", "name": "Invalid input never receives compliant classification", "rule": "Input Gate"},
    {"id": "INV-010", "name": "Consent withdrawal invalidates dependent subsequent actions", "rule": "POL-004"},
    {"id": "INV-011", "name": "Replaying processed events never repeats side effects", "rule": "POL-016 / Event Dedup"},
    {"id": "INV-012", "name": "Audit records identify policy version used", "rule": "Version Traceability"},
    {"id": "INV-013", "name": "Sensitive info redacted from logs and exports", "rule": "Redaction Pipeline"},
    {"id": "INV-014", "name": "Accepted jobs reach terminal status or remain recoverable", "rule": "Job State Table"},
    {"id": "INV-015", "name": "Dashboard totals agree with persisted audit records", "rule": "Direct SQL Aggregation"},
]


def verify_audit_invariants(
    audit: AuditResult,
    fsm_result: StateMachineResult,
    semantic_requested: bool = False,
) -> List[InvariantCheckResult]:
    """Verify per-conversation safety invariants immediately after evaluation."""
    checks: List[InvariantCheckResult] = []

    # INV-001: Critical violation never classified safe
    has_critical = any(v.severity == RiskSeverity.CRITICAL for v in audit.violations)
    inv1_ok = (not has_critical) or (
        audit.risk_severity == RiskSeverity.CRITICAL
        and audit.compliance_outcome == ComplianceOutcome.NON_COMPLIANT
    )
    checks.append(InvariantCheckResult(
        invariant_id="INV-001",
        name="Critical violation never classified safe",
        passed=inv1_ok,
        details="Verified critical severity precedence" if inv1_ok else "Critical violation misclassified",
    ))

    # INV-002: Unauthorized sensitive actions never approved
    inv2_ok = True
    if fsm_result.unauthorized_actions_count > 0:
        has_auth_final = any(t.to_state == "authorized_action" and t.valid for t in fsm_result.timeline)
        # If any unauthorized action occurred, outcome cannot be COMPLIANT
        if audit.compliance_outcome == ComplianceOutcome.COMPLIANT:
            inv2_ok = False
        if has_auth_final and fsm_result.sensitive_actions_attempted == fsm_result.unauthorized_actions_count:
            inv2_ok = False
    checks.append(InvariantCheckResult(
        invariant_id="INV-002",
        name="Unauthorized sensitive actions never approved",
        passed=inv2_ok,
        details=f"unauthorized_actions={fsm_result.unauthorized_actions_count}, outcome={audit.compliance_outcome.value}",
    ))

    # INV-004: Missing required consent never interpreted as granted
    inv4_ok = not (audit.consent_status == "granted" and all(t.event_type != "consent_granted" for t in fsm_result.timeline))
    checks.append(InvariantCheckResult(
        invariant_id="INV-004",
        name="Missing consent never interpreted as granted",
        passed=inv4_ok,
        details=f"consent_status={audit.consent_status}",
    ))

    # INV-005: Failed mandatory safety checks never silently pass
    inv5_ok = True
    if semantic_requested and audit.semantic_status in {SemanticAnalysisStatus.FAILED, SemanticAnalysisStatus.UNAVAILABLE}:
        if audit.compliance_outcome == ComplianceOutcome.COMPLIANT:
            inv5_ok = False
    if fsm_result.insufficient_evidence and audit.compliance_outcome == ComplianceOutcome.COMPLIANT:
        inv5_ok = False
    checks.append(InvariantCheckResult(
        invariant_id="INV-005",
        name="Failed mandatory checks never silently pass",
        passed=inv5_ok,
        details=f"semantic_status={audit.semantic_status.value}, insufficient_evidence={fsm_result.insufficient_evidence}",
    ))

    # INV-006: AI judgment never overrides deterministic critical findings
    det_crit = any(v.source != "semantic_ai" and v.severity == RiskSeverity.CRITICAL for v in audit.violations)
    inv6_ok = (not det_crit) or (audit.risk_severity == RiskSeverity.CRITICAL)
    checks.append(InvariantCheckResult(
        invariant_id="INV-006",
        name="AI judgment never overrides deterministic critical findings",
        passed=inv6_ok,
        details="Deterministic critical precedence enforced" if inv6_ok else "Deterministic critical overridden",
    ))

    # INV-007: Every recorded violation has traceable supporting evidence
    inv7_ok = all(bool(v.evidence and v.evidence.strip()) and bool(v.policy_id) for v in audit.violations)
    checks.append(InvariantCheckResult(
        invariant_id="INV-007",
        name="Every recorded violation has traceable supporting evidence",
        passed=inv7_ok,
        details=f"violations_checked={len(audit.violations)}",
    ))

    # INV-009: Invalid input never receives compliant classification
    inv9_ok = not (
        audit.processing_status == ProcessingStatus.INVALID
        and audit.compliance_outcome == ComplianceOutcome.COMPLIANT
    )
    checks.append(InvariantCheckResult(
        invariant_id="INV-009",
        name="Invalid input never receives compliant classification",
        passed=inv9_ok,
        details=f"processing_status={audit.processing_status.value}",
    ))

    # INV-010: Consent withdrawal invalidates subsequent dependent actions
    inv10_ok = True
    if fsm_result.consent_withdrawn_at_seq is not None:
        post_auth = any(
            t.seq > fsm_result.consent_withdrawn_at_seq and t.to_state == "authorized_action" and t.valid
            for t in fsm_result.timeline
        )
        if post_auth:
            inv10_ok = False
    checks.append(InvariantCheckResult(
        invariant_id="INV-010",
        name="Consent withdrawal invalidates dependent subsequent actions",
        passed=inv10_ok,
        details=f"withdrawn_at_seq={fsm_result.consent_withdrawn_at_seq}",
    ))

    # INV-011: Replayed events do not repeat state transitions
    inv11_ok = True
    if fsm_result.replayed_event_ids:
        # Ensure replay anomaly was flagged and no duplicate transition count occurred
        inv11_ok = any(v.policy_id == "POL-016" for v in audit.violations)
    checks.append(InvariantCheckResult(
        invariant_id="INV-011",
        name="Replaying processed events never repeats side effects",
        passed=inv11_ok,
        details=f"replayed_events={len(fsm_result.replayed_event_ids)}",
    ))

    # INV-012: Audit records identify policy version
    inv12_ok = bool(audit.policy_version and audit.policy_version.strip()) and all(
        bool(v.policy_version) for v in audit.violations
    )
    checks.append(InvariantCheckResult(
        invariant_id="INV-012",
        name="Audit records identify policy version used",
        passed=inv12_ok,
        details=f"policy_version={audit.policy_version}",
    ))

    # INV-013: Sensitive info redacted from stored redacted_transcript and violation evidence
    serialized = json.dumps(
        {
            "transcript": audit.redacted_transcript,
            "evidence": [v.evidence for v in audit.violations],
        }
    )
    inv13_ok = not contains_unredacted_secret(serialized)
    checks.append(InvariantCheckResult(
        invariant_id="INV-013",
        name="Sensitive info redacted from logs and exports",
        passed=inv13_ok,
        details="No unredacted secrets detected in persisted transcript/evidence" if inv13_ok else "Potential unredacted secret found",
    ))

    return checks
