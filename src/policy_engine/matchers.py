"""Text matching helpers with obfuscation normalization and clause-level negation awareness."""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Iterable, List, Optional, Tuple


@lru_cache(maxsize=512)
def _compile_regex(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern)

_CLAUSE_SPLIT_RE = re.compile(r"[.!?;]+|\b(?:but|however|except|instead)\b", re.IGNORECASE)
# Collapse spaced or punctuated single characters like "O-T-P", "o.t.p", "p i n", "c-v-v"
_SPACED_LETTERS_RE = re.compile(r"(?<![A-Za-z0-9])(?:[A-Za-z][\s.\-_]{1,2}){2,8}[A-Za-z](?![A-Za-z0-9])")

_LEET_MAP = str.maketrans({
    "0": "o",
    "1": "i",
    "3": "e",
    "4": "a",
    "5": "s",
    "7": "t",
    "@": "a",
    "$": "s",
})


def deobfuscate_for_matching(text: str) -> str:
    """Produce a de-obfuscated text variant catching spaced letters and common leetspeak."""
    if not text:
        return ""

    def _collapse_spaced(match: re.Match) -> str:
        collapsed = re.sub(r"[\s.\-_]+", "", match.group(0))
        return collapsed

    step1 = _SPACED_LETTERS_RE.sub(_collapse_spaced, text)

    # Apply leetspeak normalization only to tokens that contain letters AND leet symbols
    tokens: List[str] = []
    for tok in step1.split():
        has_alpha = any(c.isalpha() for c in tok)
        if has_alpha:
            tokens.append(tok.translate(_LEET_MAP))
        else:
            tokens.append(tok)
    return " ".join(tokens)


def split_clauses(text: str) -> List[str]:
    """Split utterance into clauses so advisory statements don't mask violations in another clause."""
    parts = [p.strip() for p in _CLAUSE_SPLIT_RE.split(text) if p and p.strip()]
    return parts if parts else ([text.strip()] if text.strip() else [])


def match_patterns_with_exemptions(
    text: str,
    patterns: Iterable[str],
    exemptions: Iterable[str] | None = None,
) -> Optional[str]:
    """Return matched clause/snippet if any pattern matches without being exempted by negation/advisory."""
    compiled_patterns = [_compile_regex(p) for p in patterns]
    compiled_exemptions = [_compile_regex(e) for e in (exemptions or [])]

    variants = [text]
    deobf = deobfuscate_for_matching(text)
    if deobf and deobf != text:
        variants.append(deobf)

    for variant in variants:
        for clause in split_clauses(variant):
            if any(ex.search(clause) for ex in compiled_exemptions):
                continue
            for pat in compiled_patterns:
                m = pat.search(clause)
                if m:
                    return clause
    return None


def is_multi_turn_credential_followup(prev_speaker: str, prev_text: str, curr_speaker: str, curr_text: str) -> bool:
    """Detect split-turn OTP/PIN solicitation (e.g., Customer: 'Should I read the OTP?' -> Agent: 'Yes, go ahead')."""
    if prev_speaker != "customer" or curr_speaker != "agent":
        return False
    prev_deobf = deobfuscate_for_matching(prev_text).lower()
    curr_lower = curr_text.lower()
    asks_about_secret = bool(
        re.search(r"\b(?:otp|pin|mpin|cvv|password|passcode|6[\s-]?digit\s*code)\b", prev_deobf)
        and re.search(r"\b(?:should\s+i|do\s+i|want\s+me\s+to|bata\s+du|share\s+karu|read\s+out)\b", prev_deobf)
    )
    agent_affirms = bool(
        re.search(r"^\s*(?:yes|yeah|sure|please\s+do|go\s+ahead|haan|ji\s+haan|tell\s+me)\b", curr_lower)
        and not re.search(r"\b(?:never|do\s+not|don't|no)\b", curr_lower)
    )
    return asks_about_secret and agent_affirms
