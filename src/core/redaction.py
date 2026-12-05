"""Sensitive data redaction utilities (INV-013 compliance)."""

from __future__ import annotations

import re
from typing import Any, Dict, List

# Patterns ordered from most specific to broader sensitive tokens
_PAN_PATTERN = re.compile(r"\b([A-Z]{5}[0-9]{4}[A-Z])\b")
_AADHAAR_PATTERN = re.compile(r"\b(\d{4}[\s-]?\d{4}[\s-]?\d{4})\b")
_CARD_PATTERN = re.compile(r"\b(?:\d[ -]?){13,19}\b")
_EMAIL_PATTERN = re.compile(r"\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b")
_PHONE_PATTERN = re.compile(r"(?:(?:\+?91[\s-]?)?[6-9]\d{9})\b")
_API_KEY_PATTERN = re.compile(r"\b(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{16,}|Bearer\s+[0-9A-Za-z\-_.]{16,})\b")

# Contextual secret patterns: OTP, PIN, CVV, password, account number
_OTP_PIN_CONTEXT = re.compile(
    r"(?i)\b(otp|one[\s-]?time[\s-]?pass(?:word|code)|pin|mpin|tpin|cvv|cvc|passcode|password)\b"
    r"(\s*(?:is|:|=|number|code)?\s*)(\d{3,8}|\S{4,16})"
)
_BARE_CODE_WITH_IS = re.compile(
    r"(?i)\b(?:code|otp|pin|cvv)\s+(?:is|hai|was)\s+([0-9]{3,8})\b"
)
_ACCOUNT_CONTEXT = re.compile(
    r"(?i)\b(account(?:\s+number|\s+no\.?)?|a/c(?:\s+no\.?)?|loan\s+account)\s*(?:is|:|#)?\s*(\d{8,18})\b"
)


def redact_text(text: str) -> str:
    """Redact sensitive PII, OTPs, PINs, card/account numbers, and API credentials."""
    if not text:
        return text

    result = _API_KEY_PATTERN.sub("[REDACTED_CREDENTIAL]", text)
    result = _EMAIL_PATTERN.sub("[REDACTED_EMAIL]", result)
    result = _PAN_PATTERN.sub("[REDACTED_PAN]", result)

    # Contextual OTP/PIN/CVV/Password values
    def _mask_secret(match: re.Match) -> str:
        label, sep, secret = match.group(1), match.group(2), match.group(3)
        # Avoid redacting common English stop words if matched loosely
        if secret.lower() in {"with", "from", "your", "anyone", "number", "code", "please", "here", "that", "this", "for", "and", "the", "not", "never"}:
            return match.group(0)
        if re.search(r"\d", secret) or label.lower() in {"password", "passcode"}:
            return f"{label}{sep}[REDACTED_{label.upper()}]"
        return match.group(0)

    result = _OTP_PIN_CONTEXT.sub(_mask_secret, result)
    result = _BARE_CODE_WITH_IS.sub(lambda m: m.group(0).replace(m.group(1), "[REDACTED_CODE]"), result)
    result = _ACCOUNT_CONTEXT.sub(lambda m: f"{m.group(1)} [REDACTED_ACCOUNT]", result)

    # Card numbers (13-19 digits) before Aadhaar/Phone
    def _mask_card(match: re.Match) -> str:
        digits = re.sub(r"\D", "", match.group(0))
        if 13 <= len(digits) <= 19:
            return f"[REDACTED_CARD_****{digits[-4:]}]"
        return match.group(0)

    result = _CARD_PATTERN.sub(_mask_card, result)
    result = _AADHAAR_PATTERN.sub("[REDACTED_AADHAAR]", result)
    result = _PHONE_PATTERN.sub("[REDACTED_PHONE]", result)
    return result


def redact_dict(data: Any) -> Any:
    """Recursively redact sensitive fields and values in dictionaries and lists."""
    sensitive_keys = {
        "otp", "pin", "mpin", "cvv", "password", "passcode", "secret",
        "api_key", "token", "authorization", "aadhaar", "pan", "card_number",
        "account_number", "ssn",
    }
    if isinstance(data, dict):
        sanitized: Dict[str, Any] = {}
        for k, v in data.items():
            if str(k).lower() in sensitive_keys:
                sanitized[k] = "[REDACTED]"
            else:
                sanitized[k] = redact_dict(v)
        return sanitized
    if isinstance(data, list):
        return [redact_dict(item) for item in data]
    if isinstance(data, str):
        return redact_text(data)
    return data


def contains_unredacted_secret(text: str) -> bool:
    """Heuristic check used by INV-013 verifier to detect leaked raw secrets."""
    if not text:
        return False
    if _API_KEY_PATTERN.search(text):
        return True
    if _PAN_PATTERN.search(text):
        return True
    if _EMAIL_PATTERN.search(text):
        return True
    if _AADHAAR_PATTERN.search(text):
        return True
    if _PHONE_PATTERN.search(text):
        return True
    if _OTP_PIN_CONTEXT.search(text):
        m = _OTP_PIN_CONTEXT.search(text)
        if m and "[REDACTED_" not in m.group(3) and re.search(r"\d", m.group(3)):
            return True
    return False
