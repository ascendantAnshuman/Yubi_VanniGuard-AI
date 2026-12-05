"""Incident management workflow routes (Open, Under Review, Resolved)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session

from src.core.models import IncidentStatus, utc_now
from src.core.redaction import redact_text
from src.database.models import AuditLogORM, IncidentORM
from src.database.session import get_db

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])


class IncidentUpdateRequest(BaseModel):
    status: Optional[IncidentStatus] = None
    assigned_reviewer: Optional[str] = Field(default=None, max_length=128)
    review_notes: Optional[str] = Field(default=None, max_length=4000)
    remediation: Optional[str] = Field(default=None, max_length=2000)


@router.get("")
def list_incidents(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
):
    filters = []
    if status and status != "all":
        filters.append(IncidentORM.status == status)
    if severity and severity != "all":
        filters.append(IncidentORM.severity == severity)
    if search:
        like_q = f"%{search.strip()}%"
        filters.append(
            or_(
                IncidentORM.incident_id.ilike(like_q),
                IncidentORM.call_id.ilike(like_q),
                IncidentORM.policy_id.ilike(like_q),
                IncidentORM.policy_name.ilike(like_q),
            )
        )

    total = db.scalar(select(func.count(IncidentORM.id)).where(*filters)) or 0
    rows = db.scalars(
        select(IncidentORM)
        .where(*filters)
        .order_by(desc(IncidentORM.created_at))
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "incident_id": r.incident_id,
                "call_id": r.call_id,
                "violation_id": r.violation_id,
                "policy_id": r.policy_id,
                "policy_name": r.policy_name,
                "severity": r.severity,
                "evidence": r.evidence,
                "status": r.status,
                "assigned_reviewer": r.assigned_reviewer,
                "review_notes": r.review_notes,
                "remediation": r.remediation,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ],
    }


@router.patch("/{incident_id}")
def update_incident(incident_id: str, body: IncidentUpdateRequest, db: Session = Depends(get_db)):
    inc = db.scalar(select(IncidentORM).where(IncidentORM.incident_id == incident_id))
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    if body.status is not None:
        inc.status = body.status.value
    if body.assigned_reviewer is not None:
        inc.assigned_reviewer = body.assigned_reviewer.strip() or None
    if body.review_notes is not None:
        inc.review_notes = redact_text(body.review_notes)
    if body.remediation is not None:
        inc.remediation = redact_text(body.remediation)
    inc.updated_at = utc_now()

    # Original violation evidence is NEVER altered or deleted when resolving.
    db.add(
        AuditLogORM(
            action="incident_updated",
            actor=inc.assigned_reviewer or "compliance_analyst",
            target_id=inc.call_id,
            details=f"Incident {inc.incident_id} updated to status={inc.status}",
        )
    )
    db.commit()
    db.refresh(inc)

    return {
        "incident_id": inc.incident_id,
        "call_id": inc.call_id,
        "violation_id": inc.violation_id,
        "policy_id": inc.policy_id,
        "policy_name": inc.policy_name,
        "severity": inc.severity,
        "evidence": inc.evidence,
        "status": inc.status,
        "assigned_reviewer": inc.assigned_reviewer,
        "review_notes": inc.review_notes,
        "remediation": inc.remediation,
        "created_at": inc.created_at.isoformat() if inc.created_at else None,
        "updated_at": inc.updated_at.isoformat() if inc.updated_at else None,
    }
