"""Load, validate, and manage versioned YAML policy definitions."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Tuple

import yaml

from src.core.config import get_settings
from src.core.models import PolicyDefinition, RiskSeverity


class PolicyPack:
    """In-memory validated policy registry backed by YAML configuration."""

    def __init__(self, version: str, metadata: dict, policies: List[PolicyDefinition]):
        self.version = version
        self.metadata = metadata
        self.policies: List[PolicyDefinition] = policies
        self._by_id: Dict[str, PolicyDefinition] = {p.policy_id: p for p in policies}

    def get(self, policy_id: str) -> PolicyDefinition | None:
        return self._by_id.get(policy_id)

    def enabled_policies(self) -> List[PolicyDefinition]:
        return [p for p in self.policies if p.enabled]


def load_policy_pack(path: str | Path | None = None) -> PolicyPack:
    """Load and validate policies from YAML file."""
    target = Path(path or get_settings().policy_file_path)
    if not target.exists():
        raise FileNotFoundError(f"Policy file not found: {target}")

    with target.open("r", encoding="utf-8") as fh:
        raw = yaml.safe_load(fh)

    if not isinstance(raw, dict) or "policies" not in raw:
        raise ValueError("Invalid policy YAML: missing 'policies' key")

    pack_version = str(raw.get("version", "1.0.0"))
    metadata = dict(raw.get("metadata", {}))
    policies: List[PolicyDefinition] = []
    seen_ids = set()

    for item in raw["policies"]:
        policy = PolicyDefinition(
            policy_id=item["policy_id"],
            name=item["name"],
            description=item["description"],
            category=item["category"],
            severity=RiskSeverity(item["severity"]),
            version=str(item.get("version", pack_version)),
            enabled=bool(item.get("enabled", True)),
            mandatory_invariant=bool(item.get("mandatory_invariant", False)),
            conditions=dict(item.get("conditions", {})),
            required_evidence=str(item.get("required_evidence", "")),
            recommended_action=str(item.get("recommended_action", "")),
        )
        if policy.policy_id in seen_ids:
            raise ValueError(f"Duplicate policy_id in YAML: {policy.policy_id}")
        seen_ids.add(policy.policy_id)
        policies.append(policy)

    return PolicyPack(version=pack_version, metadata=metadata, policies=policies)


def validate_policy_payload(data: dict) -> Tuple[bool, List[str]]:
    """Validate an external policy JSON/YAML object before saving/updating."""
    errors: List[str] = []
    for required_key in ("policy_id", "name", "description", "category", "severity"):
        if not data.get(required_key):
            errors.append(f"Missing required field: {required_key}")
    if data.get("severity"):
        try:
            RiskSeverity(data["severity"])
        except ValueError:
            errors.append(f"Invalid severity: {data['severity']}")
    return (len(errors) == 0, errors)
