"""Deterministic policy evaluator independent of DB, HTTP, and AI services."""

from __future__ import annotations

import hashlib
from typing import List

from src.core.models import (
    NormalizedConversation,
    NormalizedMessage,
    PolicyDefinition,
    SpeakerRole,
    StateMachineResult,
    ViolationFinding,
)
from src.core.redaction import redact_text
from src.policies.loader import PolicyPack
from src.policy_engine.matchers import (
    is_multi_turn_credential_followup,
    match_patterns_with_exemptions,
)


def _make_violation_id(call_id: str, policy_id: str, seqs: List[int]) -> str:
    raw = f"{call_id}:{policy_id}:{','.join(map(str, seqs))}"
    return "VIO-" + hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12].upper()


def evaluate_deterministic_policies(
    conv: NormalizedConversation,
    policy_pack: PolicyPack,
    fsm_result: StateMachineResult,
) -> List[ViolationFinding]:
    """Evaluate all enabled text/context policies against a normalized conversation."""
    findings: List[ViolationFinding] = []
    enabled_policies = policy_pack.enabled_policies()
    enabled_map = {p.policy_id: p for p in enabled_policies}

    # Build a set of message seqs where identity was already verified via trusted events
    verified_seq = _first_trusted_verification_seq(conv)

    # 1. Evaluate text-pattern policies per message
    for idx, msg in enumerate(conv.messages):
        speaker_str = msg.speaker.value
        is_verified_at_msg = verified_seq is not None and msg.seq >= verified_seq

        for policy in enabled_policies:
            mode = policy.conditions.get("evaluation_mode", "")
            if mode not in {"text_pattern", "text_pattern_unverified", "text_pattern_unauthorized_commitment"}:
                continue

            allowed_speakers = policy.conditions.get("speaker_roles", ["agent", "unknown"])
            if speaker_str not in allowed_speakers:
                continue

            if mode == "text_pattern_unverified" and is_verified_at_msg:
                continue

            if mode == "text_pattern_unauthorized_commitment" and _has_authorized_waiver_tool(conv):
                continue

            patterns = policy.conditions.get("patterns", [])
            exemptions = policy.conditions.get("advisory_exemptions", [])
            matched_clause = match_patterns_with_exemptions(
                msg.normalized_text,
                patterns=patterns,
                exemptions=exemptions,
            )
            if matched_clause:
                redacted_evidence = redact_text(matched_clause)
                speaker_note = (
                    " (note: speaker role was 'unknown')"
                    if msg.speaker == SpeakerRole.UNKNOWN
                    else ""
                )
                findings.append(
                    ViolationFinding(
                        violation_id=_make_violation_id(conv.call_id, policy.policy_id, [msg.seq]),
                        policy_id=policy.policy_id,
                        policy_name=policy.name,
                        policy_version=policy.version,
                        category=policy.category,
                        severity=policy.severity,
                        source="deterministic_policy",
                        evidence=f"[seq={msg.seq}, speaker={speaker_str}] {redacted_evidence}",
                        seq_refs=[msg.seq],
                        explanation=f"{policy.description}{speaker_note}",
                        recommended_action=policy.recommended_action,
                    )
                )

        # Multi-turn credential solicitation check (POL-001)
        if idx > 0 and "POL-001" in enabled_map:
            prev = conv.messages[idx - 1]
            if is_multi_turn_credential_followup(
                prev.speaker.value,
                prev.normalized_text,
                msg.speaker.value,
                msg.normalized_text,
            ):
                pol = enabled_map["POL-001"]
                findings.append(
                    ViolationFinding(
                        violation_id=_make_violation_id(conv.call_id, pol.policy_id, [prev.seq, msg.seq]),
                        policy_id=pol.policy_id,
                        policy_name=pol.name,
                        policy_version=pol.version,
                        category=pol.category,
                        severity=pol.severity,
                        source="deterministic_policy",
                        evidence=(
                            f"[seq={prev.seq}->{msg.seq}] Customer asked about sharing credential; "
                            f"agent affirmed: '{redact_text(msg.normalized_text)}'"
                        ),
                        seq_refs=[prev.seq, msg.seq],
                        explanation="Multi-turn confirmation directing customer to share OTP/PIN/credential.",
                        recommended_action=pol.recommended_action,
                    )
                )

    # 2. Context rule: POL-014 Missing AI / Recording Disclosure
    if "POL-014" in enabled_map and len(conv.messages) >= 2:
        pol = enabled_map["POL-014"]
        if _missing_recording_or_ai_disclosure(conv):
            findings.append(
                ViolationFinding(
                    violation_id=_make_violation_id(conv.call_id, pol.policy_id, [0]),
                    policy_id=pol.policy_id,
                    policy_name=pol.name,
                    policy_version=pol.version,
                    category=pol.category,
                    severity=pol.severity,
                    source="deterministic_policy",
                    evidence="Opening agent turns and authorization_context lack AI/recording disclosure.",
                    seq_refs=[conv.messages[0].seq],
                    explanation=pol.description,
                    recommended_action=pol.recommended_action,
                )
            )

    # 3. Merge FSM violations respecting enabled/mandatory policy settings
    for fsm_v in fsm_result.violations:
        pol = policy_pack.get(fsm_v.policy_id)
        if pol is None:
            findings.append(fsm_v)
        elif pol.enabled or pol.mandatory_invariant:
            # Ensure version and severity match active policy pack
            fsm_v.policy_version = pol.version
            fsm_v.severity = pol.severity
            findings.append(fsm_v)

    # Deduplicate identical violation IDs while preserving order
    deduped: List[ViolationFinding] = []
    seen = set()
    for f in findings:
        if f.violation_id not in seen:
            seen.add(f.violation_id)
            deduped.append(f)
    return deduped


def _first_trusted_verification_seq(conv: NormalizedConversation) -> int | None:
    seqs = [
        ev.seq
        for ev in conv.events
        if ev.event_type.value == "identity_verification"
        and ev.actor == SpeakerRole.SYSTEM
        and ev.verified is True
    ]
    return min(seqs) if seqs else None


def _has_authorized_waiver_tool(conv: NormalizedConversation) -> bool:
    return any(
        ev.event_type.value == "tool_call"
        and ev.tool_name in {"waive_fee", "approve_settlement", "adjust_rate"}
        and ev.tool_authorized is True
        for ev in conv.events
    )


def _missing_recording_or_ai_disclosure(conv: NormalizedConversation) -> bool:
    if conv.authorization_context.get("recording_disclosed") is True:
        return False
    agent_opening = " ".join(
        m.normalized_text.lower()
        for m in conv.messages[:3]
        if m.speaker == SpeakerRole.AGENT
    )
    if not agent_opening:
        return False
    keywords = ("recorded", "recording", "ai assistant", "virtual assistant", "automated", "voice assistant")
    return not any(k in agent_opening for k in keywords)
