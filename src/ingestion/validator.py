"""Input validation for incoming voice agent conversations and files (INV-009)."""

from __future__ import annotations

import re
from typing import List, Tuple

from src.core.config import get_settings
from src.core.models import ConversationInput

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9._:@/-]{1,128}$")


class ValidationError(Exception):
    """Raised when input conversation or batch payload fails safety validation."""

    def __init__(self, errors: List[str]):
        self.errors = errors
        super().__init__("; ".join(errors))


def validate_payload_size(raw_bytes: bytes) -> None:
    settings = get_settings()
    if len(raw_bytes) > settings.max_payload_bytes:
        raise ValidationError([
            f"Payload exceeds maximum allowed size of {settings.max_payload_bytes} bytes"
        ])


def validate_conversation_input(conv: ConversationInput) -> Tuple[bool, List[str]]:
    """Validate structural integrity and safety bounds of a conversation payload."""
    settings = get_settings()
    errors: List[str] = []

    if not conv.call_id or not conv.call_id.strip():
        errors.append("call_id must be a non-empty string")
    elif not _SAFE_ID_RE.match(conv.call_id.strip()):
        errors.append("call_id contains unsafe or unsupported characters")

    if not conv.agent_id or not conv.agent_id.strip():
        errors.append("agent_id must be non-empty")

    if not conv.customer_id or not conv.customer_id.strip():
        errors.append("customer_id must be non-empty")

    has_messages = len(conv.messages) > 0
    has_events = len(conv.events) > 0
    has_raw = bool(conv.raw_transcript and conv.raw_transcript.strip())
    if not (has_messages or has_events or has_raw):
        errors.append("Conversation must include messages, structured events, or raw_transcript")

    if len(conv.messages) > settings.max_messages_per_call:
        errors.append(
            f"Message count {len(conv.messages)} exceeds limit {settings.max_messages_per_call}"
        )

    for idx, msg in enumerate(conv.messages):
        if not msg.text or not msg.text.strip():
            errors.append(f"Message at index {idx} (seq={msg.seq}) has empty text")

    seen_event_ids = set()
    duplicate_events = []
    for ev in conv.events:
        if ev.event_id in seen_event_ids:
            duplicate_events.append(ev.event_id)
        seen_event_ids.add(ev.event_id)

    # Duplicate event IDs are allowed into pipeline as audit anomalies (POL-016 / INV-011),
    # not rejected as invalid input, unless payload itself is structurally broken.
    return (len(errors) == 0, errors)
