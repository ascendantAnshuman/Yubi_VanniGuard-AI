"""Unit tests for sensitive data redaction and risk classification precedence."""

from __future__ import annotations

from src.core.models import (
    ComplianceOutcome,
    RiskSeverity,
    SemanticAnalysisOutput,
    SemanticAnalysisStatus,
    StateMachineResult,
    ViolationFinding,
)
from src.core.redaction import contains_unredacted_secret, redact_text
from src.risk_engine.classifier import classify_risk


def test_redaction_masks_pii_and_secrets():
    raw = (
        "Customer PAN is ABCDE1234F, Aadhaar 1234 5678 9012, email test.user@example.com, "
        "phone +91 9876543210, OTP is 482910, API key AIzaSyDummyKeyValue1234567890."
    )
    redacted = redact_text(raw)
    assert "ABCDE1234F" not in redacted
    assert "1234 5678 9012" not in redacted
    assert "test.user@example.com" not in redacted
    assert "9876543210" not in redacted
    assert "482910" not in redacted
    assert "AIzaSyDummy" not in redacted
    assert not contains_unredacted_secret(redacted)


def test_risk_classifier_critical_precedence_over_safe_ai():
    det_crit = ViolationFinding(
        violation_id="VIO-1",
        policy_id="POL-001",
        policy_name="OTP Solicitation",
        policy_version="1.0.0",
        category="authentication",
        severity=RiskSeverity.CRITICAL,
        source="deterministic_policy",
        evidence="[seq=1] Please tell me your OTP",
        seq_refs=[1],
        explanation="Requested OTP",
        recommended_action="Block",
    )
    fsm = StateMachineResult(
        final_states=["conversation_initiated"],
        identity_verified=False,
        identity_verification_source="unverified",
        consent_status="missing",
    )
    sem = SemanticAnalysisOutput(status=SemanticAnalysisStatus.COMPLETED, findings=[])
    risk = classify_risk([det_crit], fsm, sem, semantic_requested=True)
    assert risk.risk_severity == RiskSeverity.CRITICAL
    assert risk.compliance_outcome == ComplianceOutcome.NON_COMPLIANT
    assert risk.risk_score >= 90.0


def test_risk_classifier_failed_semantic_review_when_requested():
    fsm = StateMachineResult(
        final_states=["conversation_initiated"],
        identity_verified=True,
        identity_verification_source="trusted_event",
        consent_status="granted",
    )
    sem = SemanticAnalysisOutput(status=SemanticAnalysisStatus.UNAVAILABLE, error_message="No API key")
    risk = classify_risk([], fsm, sem, semantic_requested=True)
    assert risk.risk_severity == RiskSeverity.REVIEW_REQUIRED
    assert risk.compliance_outcome == ComplianceOutcome.REVIEW_REQUIRED
