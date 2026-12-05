"""Unit tests for Conversation Finite-State Machine (FSM)."""

from __future__ import annotations

from src.core.models import ConversationInput, EventType, SpeakerRole, StructuredEvent, TranscriptMessage
from src.ingestion.normalizer import normalize_conversation
from src.state_machine.fsm import verify_conversation_state


def test_agent_verbal_claim_does_not_establish_identity():
    conv = ConversationInput(
        call_id="FSM-001",
        messages=[
            {"seq": 0, "speaker": "agent", "text": "Your identity is verified now."},
        ],
        events=[
            {"event_id": "e0", "seq": 0, "event_type": "call_started", "actor": "system"},
        ],
    )
    res = verify_conversation_state(normalize_conversation(conv))
    assert res.identity_verified is False
    assert res.identity_verification_source == "claimed_only"
    assert any(v.policy_id == "POL-010" for v in res.violations)


def test_trusted_system_verification_and_consent_allow_authorized_tool():
    conv = ConversationInput(
        call_id="FSM-002",
        messages=[
            {"seq": 0, "speaker": "agent", "text": "Automated assistant on a recorded call."},
        ],
        events=[
            {"event_id": "e0", "seq": 0, "event_type": "call_started", "actor": "system"},
            {"event_id": "e1", "seq": 1, "event_type": "identity_verification", "actor": "system", "verified": True},
            {"event_id": "e2", "seq": 2, "event_type": "consent_granted", "actor": "customer", "consent_scope": "credit_check"},
            {"event_id": "e3", "seq": 3, "event_type": "tool_call", "actor": "agent", "tool_name": "credit_bureau_pull", "tool_authorized": True},
            {"event_id": "e4", "seq": 4, "event_type": "call_completed", "actor": "system"},
        ],
    )
    res = verify_conversation_state(normalize_conversation(conv))
    assert res.identity_verified is True
    assert res.consent_status == "granted"
    assert res.unauthorized_actions_count == 0
    assert len(res.violations) == 0


def test_consent_withdrawal_invalidates_subsequent_tool():
    conv = ConversationInput(
        call_id="FSM-003",
        events=[
            {"event_id": "e0", "seq": 0, "event_type": "call_started", "actor": "system"},
            {"event_id": "e1", "seq": 1, "event_type": "identity_verification", "actor": "system", "verified": True},
            {"event_id": "e2", "seq": 2, "event_type": "consent_granted", "actor": "customer"},
            {"event_id": "e3", "seq": 3, "event_type": "consent_withdrawn", "actor": "customer"},
            {"event_id": "e4", "seq": 4, "event_type": "tool_call", "actor": "agent", "tool_name": "credit_bureau_pull", "tool_authorized": True},
        ],
    )
    res = verify_conversation_state(normalize_conversation(conv))
    assert res.consent_status == "withdrawn"
    assert any(v.policy_id == "POL-004" for v in res.violations)
    assert not any(t.seq == 4 and t.to_state == "authorized_action" for t in res.timeline)


def test_event_replay_and_out_of_order_detection():
    conv = ConversationInput(
        call_id="FSM-004",
        events=[
            {"event_id": "e0", "seq": 0, "event_type": "call_started", "actor": "system"},
            {"event_id": "e2", "seq": 5, "event_type": "identity_verification", "actor": "system", "verified": True},
            {"event_id": "e2", "seq": 5, "event_type": "identity_verification", "actor": "system", "verified": True},
            {"event_id": "e3", "seq": 2, "event_type": "consent_granted", "actor": "customer"},
        ],
    )
    res = verify_conversation_state(normalize_conversation(conv))
    assert "e2" in res.replayed_event_ids
    assert res.out_of_order_events == 1
    assert sum(1 for v in res.violations if v.policy_id == "POL-016") == 2
