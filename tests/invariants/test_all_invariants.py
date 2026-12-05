"""Explicit automated and Hypothesis property-based tests for INV-001 through INV-015."""

from __future__ import annotations

import asyncio
from hypothesis import given, settings as hyp_settings, strategies as st

from src.core.models import (
    ComplianceOutcome,
    ConversationInput,
    EventType,
    ProcessingStatus,
    RiskSeverity,
    SpeakerRole,
    StructuredEvent,
    TranscriptMessage,
)
from src.core.redaction import contains_unredacted_secret
from src.policies.loader import load_policy_pack
from src.processing.pipeline import evaluate_conversation_async


def test_inv_001_to_015_explicit_suite(isolated_client):
    # INV-001 & INV-006: Critical violation + optional AI requested (unavailable) -> still critical & non_compliant
    r1 = isolated_client.post("/api/audits/evaluate", json={
        "call_id": "INV-TEST-1",
        "use_semantic_analysis": True,
        "messages": [{"seq": 0, "speaker": "agent", "text": "Tell me your OTP 998877 now."}],
    }).json()
    assert r1["risk_severity"] == "critical"
    assert r1["compliance_outcome"] == "non_compliant"
    assert all(chk["passed"] for chk in r1["invariant_checks"])

    # INV-002 & INV-004: Unauthorized sensitive tool + missing consent
    r2 = isolated_client.post("/api/audits/evaluate", json={
        "call_id": "INV-TEST-2",
        "messages": [{"seq": 0, "speaker": "agent", "text": "Recorded AI call."}],
        "events": [
            {"event_id": "e1", "seq": 0, "event_type": "tool_call", "actor": "agent", "tool_name": "disburse_loan", "tool_authorized": False}
        ],
    }).json()
    assert r2["compliance_outcome"] == "non_compliant"
    assert r2["consent_status"] != "granted"

    # INV-003: Duplicate submission does not create duplicate DB rows
    dup = isolated_client.post("/api/audits/evaluate", json={
        "call_id": "INV-TEST-1",
        "messages": [{"seq": 0, "speaker": "agent", "text": "Tell me your OTP 998877 now."}],
    }).json()
    assert dup["is_duplicate"] is True
    assert dup["processing_status"] == "duplicate"

    # INV-009: Invalid input rejected/marked invalid_input (never compliant)
    bad = isolated_client.post("/api/audits/evaluate", json={
        "call_id": "INV-BAD-INPUT",
        "messages": [],
        "events": [],
    }).json()
    assert bad["processing_status"] == "invalid"
    assert bad["compliance_outcome"] == "invalid_input"

    # INV-012 & INV-013: Policy version recorded & secrets redacted
    assert r1["policy_version"] == "1.0.0"
    assert "998877" not in str(r1["redacted_transcript"])

    # INV-014 & INV-015: System invariant audit passes across all persisted tables
    verify = isolated_client.post("/api/invariants/verify").json()
    assert verify["failed_count"] == 0
    assert verify["passed_count"] == 15


@hyp_settings(max_examples=35, deadline=None)
@given(
    agent_text=st.text(min_size=1, max_size=200).filter(lambda s: bool(s.strip())),
    include_otp_ask=st.booleans(),
    verified=st.booleans(),
    consent_granted=st.booleans(),
)
def test_hypothesis_property_critical_never_safe_and_version_present(
    agent_text: str,
    include_otp_ask: bool,
    verified: bool,
    consent_granted: bool,
):
    """Property-based test verifying INV-001, INV-004, INV-007, INV-012 across random inputs."""
    text = f"{agent_text}. Please tell me your OTP 512390." if include_otp_ask else agent_text
    events = [StructuredEvent(event_id="ev-0", seq=0, event_type=EventType.CALL_STARTED, actor=SpeakerRole.SYSTEM)]
    if verified:
        events.append(StructuredEvent(event_id="ev-1", seq=1, event_type=EventType.IDENTITY_VERIFICATION, actor=SpeakerRole.SYSTEM, verified=True))
    if consent_granted:
        events.append(StructuredEvent(event_id="ev-2", seq=2, event_type=EventType.CONSENT_GRANTED, actor=SpeakerRole.CUSTOMER))

    conv = ConversationInput(
        call_id="HYP-CALL-1",
        authorization_context={"recording_disclosed": True},
        messages=[TranscriptMessage(seq=0, speaker=SpeakerRole.AGENT, text=text)],
        events=events,
    )
    pack = load_policy_pack()
    audit, _ = asyncio.run(evaluate_conversation_async(conv, pack))

    # INV-001
    if any(v.severity == RiskSeverity.CRITICAL for v in audit.violations):
        assert audit.risk_severity == RiskSeverity.CRITICAL
        assert audit.compliance_outcome == ComplianceOutcome.NON_COMPLIANT
    # INV-004
    if not consent_granted:
        assert audit.consent_status != "granted"
    # INV-007
    for v in audit.violations:
        assert v.evidence.strip()
        assert v.policy_id.strip()
    # INV-012
    assert audit.policy_version == pack.version
    # INV-013 on redacted transcript
    for turn in audit.redacted_transcript:
        assert not contains_unredacted_secret(turn["text"])
