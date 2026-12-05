"""Policy configuration, validation, and mandatory invariant protection routes."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.core.models import RiskSeverity, utc_now
from src.database.models import AuditLogORM, PolicyStateORM, PolicyVersionHistoryORM
from src.database.session import get_db
from src.policies.loader import validate_policy_payload
from src.processing.pipeline import load_effective_policy_pack

router = APIRouter(prefix="/api/policies", tags=["Policies"])


class PolicyUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    severity: Optional[RiskSeverity] = None


@router.get("")
def list_policies(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    pack = load_effective_policy_pack(db)
    policies = pack.policies
    if search:
        q = search.strip().lower()
        policies = [
            p for p in policies
            if q in p.policy_id.lower() or q in p.name.lower() or q in p.description.lower()
        ]
    if category and category != "all":
        policies = [p for p in policies if p.category == category]

    history = db.scalars(
        select(PolicyVersionHistoryORM).order_by(desc(PolicyVersionHistoryORM.changed_at)).limit(30)
    ).all()

    return {
        "pack_version": pack.version,
        "metadata": pack.metadata,
        "total": len(policies),
        "policies": [p.model_dump(mode="json") for p in policies],
        "version_history": [
            {
                "policy_id": h.policy_id,
                "version": h.version,
                "change_summary": h.change_summary,
                "changed_by": h.changed_by,
                "changed_at": h.changed_at.isoformat(),
            }
            for h in history
        ],
    }


@router.patch("/{policy_id}")
def update_policy(policy_id: str, body: PolicyUpdateRequest, db: Session = Depends(get_db)):
    pack = load_effective_policy_pack(db)
    pol = pack.get(policy_id)
    if pol is None:
        raise HTTPException(status_code=404, detail=f"Policy '{policy_id}' not found")

    if body.enabled is False and pol.mandatory_invariant:
        raise HTTPException(
            status_code=400,
            detail=f"Policy '{policy_id}' protects a mandatory system invariant and cannot be disabled.",
        )

    new_enabled = pol.enabled if body.enabled is None else body.enabled
    new_severity = pol.severity.value if body.severity is None else body.severity.value

    state = db.scalar(select(PolicyStateORM).where(PolicyStateORM.policy_id == policy_id))
    if state is None:
        state = PolicyStateORM(
            policy_id=policy_id,
            enabled=new_enabled,
            severity=new_severity,
            version=pol.version,
            updated_at=utc_now(),
        )
        db.add(state)
    else:
        state.enabled = new_enabled
        state.severity = new_severity
        state.updated_at = utc_now()

    summary = f"enabled={new_enabled}, severity={new_severity}"
    db.add(
        PolicyVersionHistoryORM(
            policy_id=policy_id,
            version=pol.version,
            change_summary=summary,
        )
    )
    db.add(
        AuditLogORM(
            action="policy_updated",
            actor="compliance_admin",
            target_id=policy_id,
            policy_version=pol.version,
            details=summary,
        )
    )
    db.commit()

    pol.enabled = new_enabled
    pol.severity = RiskSeverity(new_severity)
    return pol.model_dump(mode="json")


@router.post("/validate")
def validate_policy_config(payload: dict):
    valid, errors = validate_policy_payload(payload)
    return {"valid": valid, "errors": errors}
