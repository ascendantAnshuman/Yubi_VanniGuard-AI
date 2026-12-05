"""Conversation normalization: Unicode NFKC, zero-width stripping, speaker attribution, and redaction."""

from __future__ import annotations

import hashlib
import re
import unicodedata
from typing import List, Tuple

from src.core.models import (
    ConversationInput,
    EventType,
    NormalizedConversation,
    NormalizedMessage,
    SpeakerRole,
    StructuredEvent,
    TranscriptMessage,
)
from src.core.redaction import redact_text

_ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d\u200e\u200f\ufeff\u00ad\u2060]")
_WHITESPACE_RE = re.compile(r"\s+")
_TRANSCRIPT_LINE_RE = re.compile(
    r"^\s*(agent|bot|ai|assistant|representative|rep|advisor|customer|user|caller|client|system)\s*[:\-]\s*(.+)$",
    re.IGNORECASE,
)

_AGENT_ALIASES = {"agent", "bot", "ai", "assistant", "representative", "rep", "advisor"}
_CUSTOMER_ALIASES = {"customer", "user", "caller", "client"}


def normalize_text(text: str) -> str:
    """Apply NFKC Unicode normalization, strip zero-width obfuscation, collapse whitespace."""
    if not text:
        return ""
    cleaned = unicodedata.normalize("NFKC", text)
    cleaned = _ZERO_WIDTH_RE.sub("", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    return cleaned


def parse_raw_transcript(raw_transcript: str) -> Tuple[List[TranscriptMessage], List[str]]:
    """Parse pasted plain-text transcript lines into attributed TranscriptMessages."""
    messages: List[TranscriptMessage] = []
    warnings: List[str] = []
    seq = 0

    for raw_line in raw_transcript.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        match = _TRANSCRIPT_LINE_RE.match(line)
        if match:
            label = match.group(1).lower()
            content = match.group(2).strip()
            if label in _AGENT_ALIASES:
                speaker = SpeakerRole.AGENT
            elif label in _CUSTOMER_ALIASES:
                speaker = SpeakerRole.CUSTOMER
            elif label == "system":
                speaker = SpeakerRole.SYSTEM
            else:
                speaker = SpeakerRole.UNKNOWN
        else:
            speaker = SpeakerRole.UNKNOWN
            content = line
            warnings.append(f"Line at seq {seq} lacked explicit speaker prefix; marked unknown")

        if content:
            messages.append(TranscriptMessage(seq=seq, speaker=speaker, text=content))
            seq += 1

    return messages, warnings


def normalize_conversation(conv: ConversationInput) -> NormalizedConversation:
    """Normalize messages, events, speaker attribution, and generate redacted representations."""
    warnings: List[str] = []
    raw_messages = list(conv.messages)

    if not raw_messages and conv.raw_transcript:
        parsed_msgs, parse_warnings = parse_raw_transcript(conv.raw_transcript)
        raw_messages = parsed_msgs
        warnings.extend(parse_warnings)

    # Preserve message order by seq while noting if input arrived out of seq order
    seqs = [m.seq for m in raw_messages]
    if seqs != sorted(seqs):
        warnings.append("Input messages arrived out of sequence order")

    normalized_messages: List[NormalizedMessage] = []
    for m in raw_messages:
        norm = normalize_text(m.text)
        redacted = redact_text(norm)
        normalized_messages.append(
            NormalizedMessage(
                seq=m.seq,
                speaker=m.speaker,
                raw_text=m.text,
                normalized_text=norm,
                redacted_text=redacted,
                timestamp=m.timestamp,
            )
        )

    events: List[StructuredEvent] = list(conv.events)
    if not events and normalized_messages:
        # Synthesize minimal message events if no structured events were supplied,
        # without ever fabricating identity_verification or consent_granted.
        events = [
            StructuredEvent(
                event_id=f"{conv.call_id}-msg-{m.seq}",
                seq=m.seq,
                event_type=EventType.MESSAGE,
                actor=m.speaker,
                timestamp=m.timestamp,
            )
            for m in normalized_messages
        ]

    idem = conv.idempotency_key or hashlib.sha256(conv.call_id.encode("utf-8")).hexdigest()[:32]

    return NormalizedConversation(
        call_id=conv.call_id.strip(),
        agent_id=conv.agent_id.strip(),
        customer_id=conv.customer_id.strip(),
        call_timestamp=conv.timestamp,
        call_status=conv.call_status,
        authorization_context=dict(conv.authorization_context),
        messages=normalized_messages,
        events=events,
        idempotency_key=idem,
        use_semantic_analysis=conv.use_semantic_analysis,
        normalization_warnings=warnings,
    )
