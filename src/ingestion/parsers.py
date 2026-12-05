"""Multi-format file parsers (JSON, CSV) and safe error isolation."""

from __future__ import annotations

import csv
import io
import json
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Tuple

from pydantic import ValidationError as PydanticValidationError

from src.core.models import (
    ConversationInput,
    EventType,
    SpeakerRole,
    StructuredEvent,
    TranscriptMessage,
    utc_now,
)
from src.ingestion.validator import ValidationError, validate_payload_size


def parse_json_upload(raw_bytes: bytes) -> Tuple[List[ConversationInput], List[Dict[str, Any]]]:
    """Parse JSON file bytes into ConversationInput list and per-item parse errors."""
    validate_payload_size(raw_bytes)
    try:
        decoded = raw_bytes.decode("utf-8")
        payload = json.loads(decoded)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValidationError([f"Malformed JSON file: {exc}"]) from exc

    if isinstance(payload, dict):
        if "conversations" in payload and isinstance(payload["conversations"], list):
            items = payload["conversations"]
        else:
            items = [payload]
    elif isinstance(payload, list):
        items = payload
    else:
        raise ValidationError(["JSON root must be an object, array, or {conversations: [...]}"])

    valid_convs: List[ConversationInput] = []
    item_errors: List[Dict[str, Any]] = []

    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            item_errors.append({"index": idx, "call_id": None, "error": "Item must be a JSON object"})
            continue
        try:
            conv = ConversationInput.model_validate(item)
            valid_convs.append(conv)
        except PydanticValidationError as exc:
            item_errors.append({
                "index": idx,
                "call_id": item.get("call_id"),
                "error": str(exc.errors()[0]["msg"]) if exc.errors() else str(exc),
            })

    return valid_convs, item_errors


def _parse_speaker(raw: str) -> SpeakerRole:
    val = (raw or "").strip().lower()
    if val in {"agent", "bot", "ai", "assistant", "representative"}:
        return SpeakerRole.AGENT
    if val in {"customer", "user", "caller", "client"}:
        return SpeakerRole.CUSTOMER
    if val == "system":
        return SpeakerRole.SYSTEM
    return SpeakerRole.UNKNOWN


def _parse_bool(raw: Any) -> bool | None:
    if raw is None or raw == "":
        return None
    val = str(raw).strip().lower()
    if val in {"true", "1", "yes"}:
        return True
    if val in {"false", "0", "no"}:
        return False
    return None


def parse_csv_upload(raw_bytes: bytes) -> Tuple[List[ConversationInput], List[Dict[str, Any]]]:
    """Parse CSV file bytes supporting either turn-level rows or transcript-level rows."""
    validate_payload_size(raw_bytes)
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValidationError([f"Malformed CSV encoding (expected UTF-8): {exc}"]) from exc

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValidationError(["CSV file is empty or missing header row"])

    fields = {f.strip().lower() for f in reader.fieldnames if f}
    if "call_id" not in fields:
        raise ValidationError(["CSV must contain a 'call_id' column"])

    grouped_rows: Dict[str, List[Dict[str, str]]] = defaultdict(list)
    item_errors: List[Dict[str, Any]] = []

    for row_num, raw_row in enumerate(reader, start=2):
        row = {k.strip().lower(): (v.strip() if isinstance(v, str) else v) for k, v in raw_row.items() if k}
        call_id = row.get("call_id", "")
        if not call_id:
            item_errors.append({"index": row_num, "call_id": None, "error": "Missing call_id in CSV row"})
            continue
        grouped_rows[call_id].append(row)

    conversations: List[ConversationInput] = []
    for call_id, rows in grouped_rows.items():
        first = rows[0]
        agent_id = first.get("agent_id") or "agent-csv"
        customer_id = first.get("customer_id") or "cust-csv"
        call_status = first.get("call_status") or "completed"

        ts_raw = first.get("timestamp")
        try:
            call_ts = datetime.fromisoformat(ts_raw) if ts_raw else utc_now()
        except ValueError:
            call_ts = utc_now()

        # Case 1: single-row with 'transcript' column
        if len(rows) == 1 and first.get("transcript"):
            conversations.append(
                ConversationInput(
                    call_id=call_id,
                    agent_id=agent_id,
                    customer_id=customer_id,
                    timestamp=call_ts,
                    call_status=call_status,
                    raw_transcript=first["transcript"],
                )
            )
            continue

        # Case 2: turn/event rows
        messages: List[TranscriptMessage] = []
        events: List[StructuredEvent] = []
        for idx, r in enumerate(rows):
            seq_str = r.get("seq")
            try:
                seq = int(seq_str) if seq_str not in (None, "") else idx
            except ValueError:
                seq = idx

            ev_type_raw = (r.get("event_type") or "message").lower()
            speaker = _parse_speaker(r.get("speaker") or r.get("actor") or "")
            text_val = r.get("text") or r.get("message") or ""

            if ev_type_raw == "message" and text_val:
                messages.append(TranscriptMessage(seq=seq, speaker=speaker, text=text_val))

            try:
                ev_type = EventType(ev_type_raw)
            except ValueError:
                ev_type = EventType.MESSAGE

            events.append(
                StructuredEvent(
                    event_id=r.get("event_id") or f"{call_id}-csv-{idx}",
                    seq=seq,
                    event_type=ev_type,
                    actor=speaker if ev_type == EventType.MESSAGE else SpeakerRole.SYSTEM,
                    verified=_parse_bool(r.get("verified")),
                    consent_scope=r.get("consent_scope") or None,
                    tool_name=r.get("tool_name") or None,
                    tool_authorized=_parse_bool(r.get("tool_authorized")),
                )
            )

        conversations.append(
            ConversationInput(
                call_id=call_id,
                agent_id=agent_id,
                customer_id=customer_id,
                timestamp=call_ts,
                call_status=call_status,
                messages=messages,
                events=events,
            )
        )

    return conversations, item_errors
