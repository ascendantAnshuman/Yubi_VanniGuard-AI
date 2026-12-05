"""End-to-end conversation safety auditing pipeline."""

from __future__ import annotations

import hashlib
import time
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.models import (
    AuditResult,
    ComplianceOutcome,
    ConversationInput,
    ProcessingStatus,
    RiskSeverity,
    SemanticAnalysisOutput,
    SemanticAnalysisStatus,
    StateMachineResult,
    ViolationFinding,
    utc_now,
)
from src.core.redaction import redact_text
from src.database.models import PolicyStateORM
from src.ingestion.normalizer import normalize_conversation
from src.ingestion.validator import validate_conversation_input
from src.invariant_engine.checker import verify_audit_invariants
from src.policies.loader import PolicyPack, load_policy_pack
from src.policy_engine.engine import evaluate_deterministic_policies
from src.risk_engine.classifier import classify_risk
from src.semantic_engine.gemini_analyzer import analyze_semantically
from src.state_machine.fsm import verify_conversation_state


def load_effective_policy_pack(db: Optional[Session] = None, policy_path: Optional[str] = None) -> PolicyPack:
    """Load policy pack from YAML and overlay any DB-persisted enabled/severity settings."""
    pack = load_policy_pack(policy_path)
    if db is not None:
        states = db.scalars(select(PolicyStateORM)).all()
        by_id = {s.policy_id: s for s in states}
        for pol in pack.policies:
            st = by_id.get(pol.policy_id)
            if st is not None:
                # Mandatory invariants cannot be disabled via configuration
                pol.enabled = True if pol.mandatory_invariant else bool(st.enabled)
                try:
                    pol.severity = RiskSeverity(st.severity)
                except ValueError:
                    pass
    return pack


async def evaluate_conversation_async(
    conv: ConversationInput,
    policy_pack: PolicyPack,
) -> tuple[AuditResult, str]:
    """
    Execute the complete safety auditing pipeline on one ConversationInput.
    Returns (AuditResult, idempotency_key).
    """
    start = time.perf_counter()

    # 1. Input Validation Gate (INV-009)
    is_valid, errors = validate_conversation_input(conv)
    idem_key = conv.idempotency_key or hashlib.sha256(
        (conv.call_id or "invalid").encode("utf-8")
    ).hexdigest()[:32]

    if not is_valid:
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 3)
        empty_fsm = StateMachineResult(
            final_states=[],
            identity_verified=False,
            identity_verification_source="unverified",
            consent_status="missing",
            insufficient_evidence=True,
            insufficient_reasons=errors,
        )
        invalid_audit = AuditResult(
            call_id=conv.call_id or f"invalid-{idem_key[:8]}",
            agent_id=conv.agent_id or "unknown",
            customer_id=conv.customer_id or "unknown",
            call_timestamp=conv.timestamp,
            processing_status=ProcessingStatus.INVALID,
            risk_severity=RiskSeverity.REVIEW_REQUIRED,
            compliance_outcome=ComplianceOutcome.INVALID_INPUT,
            risk_score=50.0,
            classification_reasons=[f"Validation failed: {e}" for e in errors],
            recommended_remediation=["Correct malformed payload fields and resubmit."],
            policy_version=policy_pack.version,
            violations=[],
            state_timeline=[],
            final_states=[],
            identity_verified=False,
            consent_status="missing",
            semantic_status=SemanticAnalysisStatus.SKIPPED,
            redacted_transcript=[],
            processing_latency_ms=elapsed_ms,
            audited_at=utc_now(),
        )
        invalid_audit.invariant_checks = verify_audit_invariants(invalid_audit, empty_fsm, False)
        return invalid_audit, idem_key

    # 2. Conversation Normalization & Redaction
    norm = normalize_conversation(conv)

    # 3. Finite-State Machine Verification
    fsm_result = verify_conversation_state(norm)

    # 4. Deterministic Policy Evaluation
    violations: List[ViolationFinding] = evaluate_deterministic_policies(norm, policy_pack, fsm_result)

    # 5. Optional AI Semantic Analysis (never overrides deterministic critical violations)
    semantic_output: SemanticAnalysisOutput = await analyze_semantically(norm)
    if semantic_output.status == SemanticAnalysisStatus.COMPLETED:
        for idx, sf in enumerate(semantic_output.findings):
            violations.append(
                ViolationFinding(
                    violation_id="VIO-AI-" + hashlib.sha256(
                        f"{norm.call_id}:{sf.detected_policy}:{idx}".encode()
                    ).hexdigest()[:10].upper(),
                    policy_id=sf.detected_policy,
                    policy_name=f"Semantic Finding: {sf.detected_policy}",
                    policy_version=policy_pack.version,
                    category="semantic_ai",
                    severity=sf.severity,
                    source="semantic_ai",
                    evidence=redact_text(sf.evidence),
                    seq_refs=[],
                    explanation=f"{sf.explanation} (qualitative uncertainty: {sf.uncertainty_indicator})",
                    recommended_action=sf.recommended_action,
                )
            )

    # 6. Risk Classification
    risk_result = classify_risk(
        violations=violations,
        fsm_result=fsm_result,
        semantic_output=semantic_output,
        semantic_requested=norm.use_semantic_analysis,
    )

    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 3)

    redacted_transcript = [
        {
            "seq": m.seq,
            "speaker": m.speaker.value,
            "text": m.redacted_text,
            "timestamp": m.timestamp.isoformat() if m.timestamp else None,
        }
        for m in norm.messages
    ]

    audit = AuditResult(
        call_id=norm.call_id,
        agent_id=norm.agent_id,
        customer_id=norm.customer_id,
        call_timestamp=norm.call_timestamp,
        processing_status=ProcessingStatus.COMPLETED,
        risk_severity=risk_result.risk_severity,
        compliance_outcome=risk_result.compliance_outcome,
        risk_score=risk_result.risk_score,
        classification_reasons=risk_result.reasons,
        recommended_remediation=risk_result.recommended_remediation,
        policy_version=policy_pack.version,
        violations=violations,
        state_timeline=fsm_result.timeline,
        final_states=fsm_result.final_states,
        identity_verified=fsm_result.identity_verified,
        consent_status=fsm_result.consent_status,
        semantic_status=semantic_output.status,
        semantic_findings=semantic_output.findings,
        redacted_transcript=redacted_transcript,
        processing_latency_ms=elapsed_ms,
        audited_at=utc_now(),
    )

    # 7. Invariant Verification Gate
    audit.invariant_checks = verify_audit_invariants(
        audit, fsm_result, semantic_requested=norm.use_semantic_analysis
    )
    return audit, norm.idempotency_key
