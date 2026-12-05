"""Compliance reporting, audit logs, and redacted CSV/JSON export routes (INV-013)."""

from __future__ import annotations

import csv
import io
import json

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session, joinedload

from src.core.models import utc_now
from src.core.redaction import redact_dict, redact_text
from src.database.models import AuditLogORM, AuditResultORM
from src.database.repository import get_dashboard_summary
from src.database.session import get_db

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("/summary")
def get_compliance_report_summary(db: Session = Depends(get_db)):
    summary = get_dashboard_summary(db)
    return {
        "generated_at": utc_now().isoformat(),
        "report_type": "VaaniGuard AI Compliance Summary (Synthetic/Redacted)",
        **summary,
    }


@router.get("/export/json")
def export_audits_json(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(AuditResultORM)
        .options(joinedload(AuditResultORM.violations))
        .order_by(desc(AuditResultORM.call_timestamp))
        .limit(5000)
    ).unique().all()

    payload = {
        "exported_at": utc_now().isoformat(),
        "total_records": len(rows),
        "records": [
            redact_dict({
                "call_id": r.call_id,
                "agent_id": r.agent_id,
                "customer_id": r.customer_id,
                "call_timestamp": r.call_timestamp.isoformat(),
                "processing_status": r.processing_status,
                "risk_severity": r.risk_severity,
                "compliance_outcome": r.compliance_outcome,
                "risk_score": r.risk_score,
                "policy_version": r.policy_version,
                "violation_count": r.violation_count,
                "violations": [
                    {
                        "violation_id": v.violation_id,
                        "policy_id": v.policy_id,
                        "policy_name": v.policy_name,
                        "policy_version": v.policy_version,
                        "severity": v.severity,
                        "evidence": v.evidence,
                    }
                    for v in r.violations
                ],
                "redacted_transcript": r.redacted_transcript,
            })
            for r in rows
        ],
    }

    return Response(
        content=json.dumps(payload, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": "attachment; filename=vaaniguard_audit_report.json"},
    )


@router.get("/export/csv")
def export_audits_csv(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(AuditResultORM)
        .options(joinedload(AuditResultORM.violations))
        .order_by(desc(AuditResultORM.call_timestamp))
        .limit(5000)
    ).unique().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "call_id", "agent_id", "customer_id", "call_timestamp",
        "processing_status", "risk_severity", "compliance_outcome",
        "risk_score", "policy_version", "violation_count", "violated_policies", "redacted_evidence",
    ])

    for r in rows:
        pol_ids = ";".join(v.policy_id for v in r.violations)
        evidences = redact_text(" | ".join(v.evidence for v in r.violations))
        writer.writerow([
            r.call_id,
            r.agent_id,
            r.customer_id,
            r.call_timestamp.isoformat(),
            r.processing_status,
            r.risk_severity,
            r.compliance_outcome,
            r.risk_score,
            r.policy_version,
            r.violation_count,
            pol_ids,
            evidences,
        ])

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=vaaniguard_audit_report.csv"},
    )


@router.get("/audit-logs")
def get_audit_logs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
):
    total = db.scalar(select(func.count(AuditLogORM.id))) or 0
    rows = db.scalars(
        select(AuditLogORM)
        .order_by(desc(AuditLogORM.created_at))
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": r.id,
                "action": r.action,
                "actor": r.actor,
                "target_id": r.target_id,
                "details": redact_text(r.details),
                "policy_version": r.policy_version,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }
