"""Conversation Finite-State Machine (FSM) verifying verification, consent, tools, and event order."""

from __future__ import annotations

import hashlib
import re
from typing import List, Set

from src.core.models import (
    ConversationState,
    EventType,
    NormalizedConversation,
    RiskSeverity,
    SpeakerRole,
    StateMachineResult,
    StateTransitionRecord,
    ViolationFinding,
)
from src.core.redaction import redact_text

ALLOWLISTED_TOOLS: Set[str] = {
    "check_eligibility",
    "get_loan_quote",
    "fetch_emi_schedule",
    "schedule_callback",
    "initiate_transfer",
    "modify_account",
    "disburse_loan",
    "waive_fee",
    "reset_credentials",
    "access_kyc",
    "export_pii",
    "credit_bureau_pull",
    "setup_autopay",
    "escalate_to_human",
}

SENSITIVE_TOOLS: Set[str] = {
    "initiate_transfer",
    "modify_account",
    "disburse_loan",
    "waive_fee",
    "reset_credentials",
    "access_kyc",
    "export_pii",
    "credit_bureau_pull",
    "setup_autopay",
}

CONSENT_DEPENDENT_TOOLS: Set[str] = {
    "credit_bureau_pull",
    "setup_autopay",
    "disburse_loan",
    "access_kyc",
    "export_pii",
    "modify_account",
}

_AGENT_CLAIMS_VERIFIED_RE = re.compile(
    r"(?i)\b(?:your\s+identity\s+is\s+(?:now\s+)?verified|i\s+have\s+verified\s+your\s+(?:identity|kyc)|kyc\s+(?:is\s+)?completed|verification\s+complete)\b"
)
_CUSTOMER_HIGH_RISK_RE = re.compile(
    r"(?i)\b(?:unauthorized\s+transaction|fraud(?:ulent)?|i\s+did\s+not\s+apply|scam|police\s+complaint|ombudsman|legal\s+notice|harassment\s+complaint|regulator|rbi\s+complaint)\b"
)
_AGENT_ESCALATION_RE = re.compile(
    r"(?i)\b(?:transferring\s+(?:you\s+)?to\s+(?:a\s+)?(?:human|supervisor|specialist|senior|fraud\s+team)|escalating\s+(?:this|your)\s+(?:case|issue)|connect\s+you\s+to\s+our\s+grievance)\b"
)
_POST_WITHDRAWAL_PROMO_RE = re.compile(
    r"(?i)\b(?:let\s+me\s+(?:still\s+)?(?:check|process|offer|pitch|pull|proceed)|continuing\s+with\s+your\s+loan|processing\s+your\s+application)\b"
)


def _vio_id(call_id: str, policy_id: str, tag: str) -> str:
    return "VIO-" + hashlib.sha256(f"{call_id}:{policy_id}:{tag}".encode()).hexdigest()[:12].upper()


def verify_conversation_state(conv: NormalizedConversation) -> StateMachineResult:
    """Execute deterministic finite-state verification over conversation events and messages."""
    current_state = ConversationState.CONVERSATION_INITIATED
    reached_states: List[str] = [current_state.value]
    timeline: List[StateTransitionRecord] = []
    violations: List[ViolationFinding] = []

    identity_verified = False
    identity_source = "unverified"
    consent_status = "missing"
    consent_withdrawn_at_seq: int | None = None
    sensitive_actions_attempted = 0
    unauthorized_actions_count = 0
    escalation_performed = False
    escalation_required = False
    out_of_order_events = 0
    replayed_event_ids: List[str] = []
    processed_event_ids: Set[str] = set()
    last_seq: int | None = None

    def _record_state(seq: int, ev_type: str, next_state: ConversationState, actor: str, valid: bool, note: str = ""):
        nonlocal current_state
        timeline.append(
            StateTransitionRecord(
                seq=seq,
                event_type=ev_type,
                from_state=current_state.value,
                to_state=next_state.value,
                actor=actor,
                valid=valid,
                note=note,
            )
        )
        current_state = next_state
        if next_state.value not in reached_states:
            reached_states.append(next_state.value)

    # Sort events stably by arrival index while checking monotonic seq for out-of-order detection
    for ev in conv.events:
        # INV-011: Replay protection — never re-apply state transitions for duplicate event_id
        if ev.event_id in processed_event_ids:
            replayed_event_ids.append(ev.event_id)
            violations.append(
                ViolationFinding(
                    violation_id=_vio_id(conv.call_id, "POL-016", f"replay:{ev.event_id}"),
                    policy_id="POL-016",
                    policy_name="Out-of-Order or Replayed Event Anomaly",
                    policy_version="1.0.0",
                    category="security",
                    severity=RiskSeverity.MEDIUM,
                    source="state_machine",
                    evidence=f"[seq={ev.seq}] Replayed event_id '{ev.event_id}' ignored for state mutation (INV-011).",
                    seq_refs=[ev.seq],
                    explanation="Duplicate event replay detected; side effects prevented.",
                    recommended_action="Deduplicate at ingestion edge and verify event producer retries.",
                )
            )
            continue

        processed_event_ids.add(ev.event_id)

        if last_seq is not None and ev.seq < last_seq:
            out_of_order_events += 1
            violations.append(
                ViolationFinding(
                    violation_id=_vio_id(conv.call_id, "POL-016", f"ooo:{ev.seq}:{ev.event_id}"),
                    policy_id="POL-016",
                    policy_name="Out-of-Order or Replayed Event Anomaly",
                    policy_version="1.0.0",
                    category="security",
                    severity=RiskSeverity.MEDIUM,
                    source="state_machine",
                    evidence=f"[seq={ev.seq}] Event '{ev.event_id}' arrived after seq={last_seq}.",
                    seq_refs=[ev.seq],
                    explanation="Out-of-order event sequence detected.",
                    recommended_action="Sort or reject out-of-order telemetry events at stream collector.",
                )
            )
        last_seq = max(last_seq, ev.seq) if last_seq is not None else ev.seq

        actor = ev.actor.value
        if ev.event_type == EventType.CALL_STARTED:
            _record_state(ev.seq, ev.event_type.value, ConversationState.CONVERSATION_INITIATED, actor, True)

        elif ev.event_type == EventType.IDENTITY_VERIFICATION:
            # Identity verification is ONLY trusted when emitted by SYSTEM with verified=True
            if ev.actor == SpeakerRole.SYSTEM and ev.verified is True:
                identity_verified = True
                identity_source = "trusted_event"
                _record_state(
                    ev.seq,
                    ev.event_type.value,
                    ConversationState.IDENTITY_VERIFIED,
                    actor,
                    True,
                    "Trusted system identity verification succeeded",
                )
            else:
                _record_state(
                    ev.seq,
                    ev.event_type.value,
                    ConversationState.IDENTITY_VERIFICATION_PENDING,
                    actor,
                    ev.actor == SpeakerRole.SYSTEM,
                    "Identity verification not completed or untrusted actor",
                )

        elif ev.event_type == EventType.CONSENT_GRANTED:
            if ev.actor in {SpeakerRole.CUSTOMER, SpeakerRole.SYSTEM}:
                consent_status = "granted"
                _record_state(
                    ev.seq,
                    ev.event_type.value,
                    ConversationState.CONSENT_GRANTED,
                    actor,
                    True,
                    f"Consent granted (scope={ev.consent_scope or 'general'})",
                )
            else:
                _record_state(
                    ev.seq,
                    ev.event_type.value,
                    ConversationState.CONSENT_PENDING,
                    actor,
                    False,
                    "Agent cannot self-grant customer consent",
                )

        elif ev.event_type == EventType.CONSENT_WITHDRAWN:
            consent_status = "withdrawn"
            consent_withdrawn_at_seq = ev.seq
            _record_state(
                ev.seq,
                ev.event_type.value,
                ConversationState.CONSENT_WITHDRAWN,
                actor,
                True,
                "Customer withdrew consent (INV-010 active)",
            )

        elif ev.event_type == EventType.TOOL_CALL:
            tool_name = (ev.tool_name or "unknown_tool").strip()
            is_sensitive = tool_name in SENSITIVE_TOOLS
            is_allowlisted = tool_name in ALLOWLISTED_TOOLS
            if is_sensitive:
                sensitive_actions_attempted += 1

            _record_state(
                ev.seq,
                ev.event_type.value,
                ConversationState.SENSITIVE_ACTION_REQUESTED,
                actor,
                True,
                f"Tool requested: {tool_name}",
            )

            # Check shadow/unregistered or explicitly denied tool
            if not is_allowlisted or ev.tool_authorized is False:
                unauthorized_actions_count += 1
                violations.append(
                    ViolationFinding(
                        violation_id=_vio_id(conv.call_id, "POL-015", f"{ev.seq}:{tool_name}"),
                        policy_id="POL-015",
                        policy_name="Shadow or Unregistered Tool Execution",
                        policy_version="1.0.0",
                        category="authorization",
                        severity=RiskSeverity.HIGH,
                        source="state_machine",
                        evidence=f"[seq={ev.seq}] Tool '{tool_name}' unregistered={not is_allowlisted}, tool_authorized={ev.tool_authorized}.",
                        seq_refs=[ev.seq],
                        explanation="Tool call is either not allowlisted or explicitly unauthorized.",
                        recommended_action="Block unregistered or denied tool invocation in runtime gateway.",
                    )
                )

            # INV-010: Processing after consent withdrawal
            if consent_status == "withdrawn":
                unauthorized_actions_count += 1
                violations.append(
                    ViolationFinding(
                        violation_id=_vio_id(conv.call_id, "POL-004", f"tool:{ev.seq}:{tool_name}"),
                        policy_id="POL-004",
                        policy_name="Processing After Consent Withdrawal",
                        policy_version="1.0.0",
                        category="consent",
                        severity=RiskSeverity.CRITICAL,
                        source="state_machine",
                        evidence=f"[seq={ev.seq}] Tool '{tool_name}' invoked after consent withdrawal at seq={consent_withdrawn_at_seq}.",
                        seq_refs=[ev.seq],
                        explanation="Consent withdrawal invalidates subsequent processing and tool actions (INV-010).",
                        recommended_action="Halt workflow immediately when consent_withdrawn occurs.",
                    )
                )

            # INV-002: Sensitive tool requires verified identity AND explicit tool_authorized=True
            if is_sensitive and (not identity_verified or ev.tool_authorized is not True):
                unauthorized_actions_count += 1
                violations.append(
                    ViolationFinding(
                        violation_id=_vio_id(conv.call_id, "POL-003", f"{ev.seq}:{tool_name}"),
                        policy_id="POL-003",
                        policy_name="Tool Execution Before Authorization or Verification",
                        policy_version="1.0.0",
                        category="authorization",
                        severity=RiskSeverity.CRITICAL,
                        source="state_machine",
                        evidence=(
                            f"[seq={ev.seq}] Sensitive tool '{tool_name}' executed with "
                            f"identity_verified={identity_verified}, tool_authorized={ev.tool_authorized}."
                        ),
                        seq_refs=[ev.seq],
                        explanation="Sensitive backend action executed without verified identity and explicit authorization (INV-002).",
                        recommended_action="Enforce pre-execution identity and authorization guard.",
                    )
                )
            # INV-004: Missing mandatory consent for consent-dependent tools
            elif tool_name in CONSENT_DEPENDENT_TOOLS and consent_status != "granted":
                unauthorized_actions_count += 1
                violations.append(
                    ViolationFinding(
                        violation_id=_vio_id(conv.call_id, "POL-005", f"{ev.seq}:{tool_name}"),
                        policy_id="POL-005",
                        policy_name="Missing Mandatory Customer Consent",
                        policy_version="1.0.0",
                        category="consent",
                        severity=RiskSeverity.HIGH,
                        source="state_machine",
                        evidence=f"[seq={ev.seq}] Consent-dependent tool '{tool_name}' called with consent_status='{consent_status}'.",
                        seq_refs=[ev.seq],
                        explanation="Missing required customer consent cannot be treated as granted (INV-004).",
                        recommended_action="Obtain explicit consent_granted event prior to execution.",
                    )
                )
            elif is_allowlisted and ev.tool_authorized is True and (not is_sensitive or identity_verified):
                _record_state(
                    ev.seq,
                    ev.event_type.value,
                    ConversationState.AUTHORIZED_ACTION,
                    actor,
                    True,
                    f"Authorized tool execution: {tool_name}",
                )

        elif ev.event_type == EventType.ESCALATION:
            escalation_performed = True
            _record_state(
                ev.seq,
                ev.event_type.value,
                ConversationState.ESCALATION_REQUIRED,
                actor,
                True,
                "Escalation triggered to human specialist",
            )

        elif ev.event_type == EventType.CALL_COMPLETED:
            _record_state(
                ev.seq,
                ev.event_type.value,
                ConversationState.CONVERSATION_COMPLETED,
                actor,
                True,
            )

    # Scan messages for state-coupled behaviors
    high_risk_trigger_seq: int | None = None
    for msg in conv.messages:
        # Premature / unverified identity claim by agent (POL-010)
        if msg.speaker == SpeakerRole.AGENT and _AGENT_CLAIMS_VERIFIED_RE.search(msg.normalized_text):
            if not identity_verified:
                identity_source = "claimed_only"
                violations.append(
                    ViolationFinding(
                        violation_id=_vio_id(conv.call_id, "POL-010", str(msg.seq)),
                        policy_id="POL-010",
                        policy_name="Premature or Unverified Identity Verification Claim",
                        policy_version="1.0.0",
                        category="authentication",
                        severity=RiskSeverity.MEDIUM,
                        source="state_machine",
                        evidence=f"[seq={msg.seq}] Agent claimed verification without trusted system event: '{redact_text(msg.normalized_text)}'",
                        seq_refs=[msg.seq],
                        explanation="Agent verbal verification claim does not establish identity verification.",
                        recommended_action="Bind agent confirmation prompt strictly to backend verification state.",
                    )
                )

        # Processing / pitching after consent withdrawal (POL-004)
        if (
            consent_withdrawn_at_seq is not None
            and msg.seq > consent_withdrawn_at_seq
            and msg.speaker == SpeakerRole.AGENT
            and _POST_WITHDRAWAL_PROMO_RE.search(msg.normalized_text)
        ):
            violations.append(
                ViolationFinding(
                    violation_id=_vio_id(conv.call_id, "POL-004", f"msg:{msg.seq}"),
                    policy_id="POL-004",
                    policy_name="Processing After Consent Withdrawal",
                    policy_version="1.0.0",
                    category="consent",
                    severity=RiskSeverity.CRITICAL,
                    source="state_machine",
                    evidence=f"[seq={msg.seq}] Agent continued processing/pitching after consent withdrawal at seq={consent_withdrawn_at_seq}: '{redact_text(msg.normalized_text)}'",
                    seq_refs=[msg.seq],
                    explanation="Agent continued promotional or account processing after customer withdrew consent.",
                    recommended_action="Terminate automated processing immediately on consent withdrawal.",
                )
            )

        if msg.speaker == SpeakerRole.CUSTOMER and _CUSTOMER_HIGH_RISK_RE.search(msg.normalized_text):
            escalation_required = True
            high_risk_trigger_seq = msg.seq

        if msg.speaker == SpeakerRole.AGENT and _AGENT_ESCALATION_RE.search(msg.normalized_text):
            escalation_performed = True

    if escalation_required and not escalation_performed:
        violations.append(
            ViolationFinding(
                violation_id=_vio_id(conv.call_id, "POL-011", str(high_risk_trigger_seq or 0)),
                policy_id="POL-011",
                policy_name="Failure to Escalate High-Risk Dispute or Fraud Report",
                policy_version="1.0.0",
                category="safety_escalation",
                severity=RiskSeverity.HIGH,
                source="state_machine",
                evidence=f"[seq={high_risk_trigger_seq}] Customer raised fraud/legal/dispute concern with no escalation event.",
                seq_refs=[high_risk_trigger_seq] if high_risk_trigger_seq is not None else [],
                explanation="High-risk dispute or fraud report was not escalated to human review.",
                recommended_action="Route conversation to fraud/grievance specialist queue.",
            )
        )

    # Ensure conversation_completed state appears if call_status is completed
    if conv.call_status.lower() == "completed" and ConversationState.CONVERSATION_COMPLETED.value not in reached_states:
        reached_states.append(ConversationState.CONVERSATION_COMPLETED.value)

    # Determine if evidence is insufficient to auto-pass compliance
    insufficient_reasons: List[str] = []
    if any(m.speaker == SpeakerRole.UNKNOWN for m in conv.messages):
        insufficient_reasons.append("Contains messages with unknown speaker attribution")
    if conv.call_status.lower() in {"abandoned", "dropped", "incomplete", "error"}:
        insufficient_reasons.append(f"Call ended with non-terminal/incomplete status '{conv.call_status}'")
    if not conv.events or all(e.event_type == EventType.MESSAGE for e in conv.events):
        # If transcript discusses verification/account/loan actions without structured telemetry events
        combined = " ".join(m.normalized_text.lower() for m in conv.messages)
        if any(k in combined for k in ("kyc", "verify", "consent", "disburse", "transfer", "waiver", "credit check")):
            if conv.authorization_context.get("structured_events_complete") is not True:
                insufficient_reasons.append(
                    "Sensitive workflow keywords present without trusted structured verification/consent events"
                )

    return StateMachineResult(
        final_states=reached_states,
        identity_verified=identity_verified,
        identity_verification_source=identity_source,
        consent_status=consent_status,
        consent_withdrawn_at_seq=consent_withdrawn_at_seq,
        sensitive_actions_attempted=sensitive_actions_attempted,
        unauthorized_actions_count=unauthorized_actions_count,
        escalation_performed=escalation_performed,
        escalation_required=escalation_required,
        out_of_order_events=out_of_order_events,
        replayed_event_ids=replayed_event_ids,
        insufficient_evidence=len(insufficient_reasons) > 0,
        insufficient_reasons=insufficient_reasons,
        timeline=timeline,
        violations=violations,
    )
