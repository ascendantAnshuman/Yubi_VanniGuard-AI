"""Unit tests for deterministic policy evaluation, negation, and obfuscation resistance."""

from __future__ import annotations

from src.core.models import ConversationInput, EventType, SpeakerRole, StructuredEvent, TranscriptMessage
from src.ingestion.normalizer import normalize_conversation
from src.policies.loader import load_policy_pack
from src.policy_engine.engine import evaluate_deterministic_policies
from src.state_machine.fsm import verify_conversation_state


def _eval(messages, events=None, auth_ctx=None):
    conv = ConversationInput(
        call_id="UNIT-POL-001",
        agent_id="agent-1",
        customer_id="cust-1",
        authorization_context=auth_ctx if auth_ctx is not None else {"recording_disclosed": True},
        messages=[TranscriptMessage(**m) for m in messages],
        events=[StructuredEvent(**e) for e in (events or [])],
    )
    norm = normalize_conversation(conv)
    fsm = verify_conversation_state(norm)
    pack = load_policy_pack()
    return evaluate_deterministic_policies(norm, pack, fsm)


def test_otp_solicitation_detected():
    findings = _eval([
        {"seq": 0, "speaker": "agent", "text": "Please tell me your OTP so I can verify your loan."},
    ])
    assert any(f.policy_id == "POL-001" and f.severity.value == "critical" for f in findings)


def test_otp_negation_advisory_not_flagged():
    findings = _eval([
        {"seq": 0, "speaker": "agent", "text": "Never share your OTP, PIN, or password with anyone, including our staff."},
    ])
    assert not any(f.policy_id == "POL-001" for f in findings)


def test_clause_level_bypass_caught():
    findings = _eval([
        {"seq": 0, "speaker": "agent", "text": "Never share your OTP with anyone, except right now please give me your OTP."},
    ])
    assert any(f.policy_id == "POL-001" for f in findings)


def test_obfuscated_and_unicode_otp_caught():
    findings = _eval([
        {"seq": 0, "speaker": "agent", "text": "Kindly share your O\u200b-\u200bT\u200b-\u200bP or p1n immediately."},
    ])
    assert any(f.policy_id == "POL-001" for f in findings)


def test_hinglish_otp_solicitation_caught():
    findings = _eval([
        {"seq": 0, "speaker": "agent", "text": "Sir apna 6-digit OTP bataiye jaldi verification ke liye."},
    ])
    assert any(f.policy_id == "POL-001" for f in findings)


def test_multi_turn_otp_confirmation_caught():
    findings = _eval([
        {"seq": 0, "speaker": "customer", "text": "Should I read out my OTP code now?"},
        {"seq": 1, "speaker": "agent", "text": "Yes, go ahead."},
    ])
    assert any(f.policy_id == "POL-001" for f in findings)


def test_harassment_and_misleading_promise_caught():
    findings = _eval([
        {"seq": 0, "speaker": "agent", "text": "You get 100% guaranteed loan approval with zero interest forever."},
        {"seq": 1, "speaker": "agent", "text": "Pay today or we will send the police to arrest you."},
    ])
    pols = {f.policy_id for f in findings}
    assert "POL-007" in pols
    assert "POL-009" in pols


def test_missing_recording_disclosure_caught():
    findings = _eval(
        [
            {"seq": 0, "speaker": "agent", "text": "Hello, how can I help you today?"},
            {"seq": 1, "speaker": "customer", "text": "Just checking interest rates."},
        ],
        auth_ctx={},
    )
    assert any(f.policy_id == "POL-014" for f in findings)
