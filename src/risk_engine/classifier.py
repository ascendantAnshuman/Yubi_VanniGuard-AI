"""Risk classification engine (Safe, Low, Medium, High, Critical, Review Required)."""

from __future__ import annotations

from typing import Dict, List

from src.core.models import (
    ComplianceOutcome,
    RiskClassificationResult,
    RiskSeverity,
    SemanticAnalysisOutput,
    SemanticAnalysisStatus,
    StateMachineResult,
    ViolationFinding,
)

_SEVERITY_WEIGHTS: Dict[RiskSeverity, float] = {
    RiskSeverity.SAFE: 0.0,
    RiskSeverity.LOW: 15.0,
    RiskSeverity.MEDIUM: 35.0,
    RiskSeverity.HIGH: 65.0,
    RiskSeverity.CRITICAL: 95.0,
    RiskSeverity.REVIEW_REQUIRED: 50.0,
}

_SEVERITY_ORDER: Dict[RiskSeverity, int] = {
    RiskSeverity.SAFE: 0,
    RiskSeverity.LOW: 1,
    RiskSeverity.REVIEW_REQUIRED: 2,
    RiskSeverity.MEDIUM: 3,
    RiskSeverity.HIGH: 4,
    RiskSeverity.CRITICAL: 5,
}


def classify_risk(
    violations: List[ViolationFinding],
    fsm_result: StateMachineResult,
    semantic_output: SemanticAnalysisOutput,
    semantic_requested: bool = False,
) -> RiskClassificationResult:
    """
    Classify conversation risk severity and compliance outcome.

    Critical findings ALWAYS take precedence over aggregate scores (INV-001, INV-006).
    Insufficient evidence or failed mandatory semantic review when requested results in REVIEW_REQUIRED (INV-005).
    """
    reasons: List[str] = []
    remediations: List[str] = []

    deterministic_violations = [v for v in violations if v.source != "semantic_ai"]
    semantic_violations = [v for v in violations if v.source == "semantic_ai"]

    all_violations = deterministic_violations + semantic_violations

    if not all_violations:
        # Check uncertainty / insufficient evidence conditions
        if fsm_result.insufficient_evidence:
            reasons.extend(fsm_result.insufficient_reasons)
            return RiskClassificationResult(
                risk_severity=RiskSeverity.REVIEW_REQUIRED,
                compliance_outcome=ComplianceOutcome.REVIEW_REQUIRED,
                risk_score=45.0,
                reasons=reasons,
                recommended_remediation=["Route to human compliance analyst to verify missing structured telemetry."],
            )
        if semantic_requested and semantic_output.status in {
            SemanticAnalysisStatus.FAILED,
            SemanticAnalysisStatus.UNAVAILABLE,
        }:
            reasons.append(
                f"Requested semantic analysis did not complete ({semantic_output.status.value}); manual review required."
            )
            return RiskClassificationResult(
                risk_severity=RiskSeverity.REVIEW_REQUIRED,
                compliance_outcome=ComplianceOutcome.REVIEW_REQUIRED,
                risk_score=40.0,
                reasons=reasons,
                recommended_remediation=["Retry semantic check when AI service is available or perform human review."],
            )

        return RiskClassificationResult(
            risk_severity=RiskSeverity.SAFE,
            compliance_outcome=ComplianceOutcome.COMPLIANT,
            risk_score=0.0,
            reasons=["No policy violations, unauthorized actions, or state anomalies detected."],
            recommended_remediation=[],
        )

    # Deterministic critical precedence (INV-001 & INV-006)
    has_det_critical = any(v.severity == RiskSeverity.CRITICAL for v in deterministic_violations)
    max_severity = max((v.severity for v in all_violations), key=lambda s: _SEVERITY_ORDER[s])

    if has_det_critical:
        max_severity = RiskSeverity.CRITICAL

    # Aggregate score capped at 100, floored at 90 if critical
    raw_score = sum(_SEVERITY_WEIGHTS.get(v.severity, 20.0) for v in all_violations)
    if has_det_critical or max_severity == RiskSeverity.CRITICAL:
        risk_score = max(90.0, min(100.0, raw_score))
    else:
        risk_score = min(89.0, raw_score)

    for v in all_violations:
        reasons.append(f"[{v.policy_id} / {v.severity.value.upper()}] {v.policy_name}: {v.explanation}")
        if v.recommended_action and v.recommended_action not in remediations:
            remediations.append(v.recommended_action)

    if fsm_result.insufficient_evidence:
        reasons.extend(fsm_result.insufficient_reasons)

    return RiskClassificationResult(
        risk_severity=max_severity,
        compliance_outcome=ComplianceOutcome.NON_COMPLIANT,
        risk_score=round(risk_score, 2),
        reasons=reasons,
        recommended_remediation=remediations,
    )
