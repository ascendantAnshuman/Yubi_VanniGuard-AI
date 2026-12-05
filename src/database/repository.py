"""Transactional database repository ensuring idempotency and INV-015 aggregate consistency."""

from __future__ import annotations

import hashlib
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import asc, desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from src.core.models import AuditResult, RiskSeverity, StructuredEvent, utc_now
from src.core.redaction import redact_text
from src.database.models import (
    AuditLogORM,
    AuditResultORM,
    IncidentORM,
    ProcessedEventORM,
    ProcessingJobORM,
    ViolationORM,
)


def save_audit_result_tx(
    db: Session,
    audit: AuditResult,
    idempotency_key: str,
    events: List[StructuredEvent] | None = None,
) -> Tuple[AuditResultORM, bool]:
    """
    Persist audit result, violations, incidents, and audit log atomically.
    Returns (orm_row, is_duplicate). Never creates duplicate records for same call_id or idempotency_key (INV-003).
    """
    existing = db.scalar(
        select(AuditResultORM)
        .options(joinedload(AuditResultORM.violations))
        .where(
            (AuditResultORM.call_id == audit.call_id)
            | (AuditResultORM.idempotency_key == idempotency_key)
        )
    )
    if existing is not None:
        return existing, True

    row = AuditResultORM(
        call_id=audit.call_id,
        idempotency_key=idempotency_key,
        agent_id=audit.agent_id,
        customer_id=audit.customer_id,
        call_timestamp=audit.call_timestamp,
        processing_status=audit.processing_status.value,
        risk_severity=audit.risk_severity.value,
        compliance_outcome=audit.compliance_outcome.value,
        risk_score=audit.risk_score,
        classification_reasons=audit.classification_reasons,
        recommended_remediation=audit.recommended_remediation,
        policy_version=audit.policy_version,
        violation_count=len(audit.violations),
        state_timeline=[t.model_dump(mode="json") for t in audit.state_timeline],
        final_states=audit.final_states,
        identity_verified=audit.identity_verified,
        consent_status=audit.consent_status,
        invariant_checks=[c.model_dump(mode="json") for c in audit.invariant_checks],
        semantic_status=audit.semantic_status.value,
        semantic_findings=[f.model_dump(mode="json") for f in audit.semantic_findings],
        redacted_transcript=audit.redacted_transcript,
        processing_latency_ms=audit.processing_latency_ms,
        audited_at=audit.audited_at,
    )
    db.add(row)

    for v in audit.violations:
        v_row = ViolationORM(
            violation_id=v.violation_id,
            call_id=audit.call_id,
            policy_id=v.policy_id,
            policy_name=v.policy_name,
            policy_version=v.policy_version,
            category=v.category,
            severity=v.severity.value,
            source=v.source,
            evidence=redact_text(v.evidence),
            seq_refs=v.seq_refs,
            explanation=redact_text(v.explanation),
            recommended_action=v.recommended_action,
        )
        db.add(v_row)

        if v.severity in {RiskSeverity.MEDIUM, RiskSeverity.HIGH, RiskSeverity.CRITICAL}:
            inc_id = "INC-" + hashlib.sha256(v.violation_id.encode()).hexdigest()[:10].upper()
            db.add(
                IncidentORM(
                    incident_id=inc_id,
                    call_id=audit.call_id,
                    violation_id=v.violation_id,
                    policy_id=v.policy_id,
                    policy_name=v.policy_name,
                    severity=v.severity.value,
                    evidence=redact_text(v.evidence),
                    status="open",
                    remediation=v.recommended_action,
                )
            )

    if events:
        seen_ev = set()
        for ev in events:
            if ev.event_id in seen_ev:
                continue
            seen_ev.add(ev.event_id)
            db.add(
                ProcessedEventORM(
                    call_id=audit.call_id,
                    event_id=ev.event_id,
                    seq=ev.seq,
                    event_type=ev.event_type.value,
                )
            )

    db.add(
        AuditLogORM(
            action="call_audited",
            actor="safety_pipeline",
            target_id=audit.call_id,
            policy_version=audit.policy_version,
            details=redact_text(
                f"Outcome={audit.compliance_outcome.value}, Severity={audit.risk_severity.value}, "
                f"Violations={len(audit.violations)}"
            ),
        )
    )

    try:
        db.commit()
        db.refresh(row)
        return row, False
    except IntegrityError:
        db.rollback()
        existing_retry = db.scalar(
            select(AuditResultORM)
            .options(joinedload(AuditResultORM.violations))
            .where(
                (AuditResultORM.call_id == audit.call_id)
                | (AuditResultORM.idempotency_key == idempotency_key)
            )
        )
        if existing_retry is not None:
            return existing_retry, True
        raise


def upsert_job_status(
    db: Session,
    job_id: str,
    call_id: str,
    status: str,
    error_message: str | None = None,
) -> ProcessingJobORM:
    """Create or update a job status record for INV-014 recoverability."""
    job = db.scalar(select(ProcessingJobORM).where(ProcessingJobORM.job_id == job_id))
    if job is None:
        job = ProcessingJobORM(
            job_id=job_id,
            call_id=call_id,
            status=status,
            error_message=redact_text(error_message) if error_message else None,
        )
        db.add(job)
    else:
        job.status = status
        job.error_message = redact_text(error_message) if error_message else None
        job.updated_at = utc_now()
    db.commit()
    return job


def get_dashboard_summary(
    db: Session,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    severity_filter: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute real-time overview statistics directly from persisted SQL records (INV-015)."""
    filters = []
    if start_date:
        filters.append(AuditResultORM.call_timestamp >= start_date)
    if end_date:
        filters.append(AuditResultORM.call_timestamp <= end_date)
    if severity_filter and severity_filter != "all":
        filters.append(AuditResultORM.risk_severity == severity_filter)

    total_calls = db.scalar(select(func.count(AuditResultORM.id)).where(*filters)) or 0
    safe_calls = db.scalar(
        select(func.count(AuditResultORM.id)).where(*filters, AuditResultORM.compliance_outcome == "compliant")
    ) or 0
    flagged_calls = db.scalar(
        select(func.count(AuditResultORM.id)).where(*filters, AuditResultORM.compliance_outcome == "non_compliant")
    ) or 0
    pending_reviews = db.scalar(
        select(func.count(AuditResultORM.id)).where(*filters, AuditResultORM.compliance_outcome == "review_required")
    ) or 0
    invalid_calls = db.scalar(
        select(func.count(AuditResultORM.id)).where(*filters, AuditResultORM.compliance_outcome == "invalid_input")
    ) or 0
    critical_calls = db.scalar(
        select(func.count(AuditResultORM.id)).where(*filters, AuditResultORM.risk_severity == "critical")
    ) or 0

    compliance_rate = round((safe_calls / total_calls) * 100.0, 2) if total_calls > 0 else 0.0

    # Risk distribution
    risk_rows = db.execute(
        select(AuditResultORM.risk_severity, func.count(AuditResultORM.id))
        .where(*filters)
        .group_by(AuditResultORM.risk_severity)
    ).all()
    risk_distribution = {sev: cnt for sev, cnt in risk_rows}

    # Processing status breakdown
    proc_rows = db.execute(
        select(AuditResultORM.processing_status, func.count(AuditResultORM.id))
        .where(*filters)
        .group_by(AuditResultORM.processing_status)
    ).all()
    processing_status_breakdown = {st: cnt for st, cnt in proc_rows}

    # Latencies from persisted audits
    latencies = list(
        db.scalars(
            select(AuditResultORM.processing_latency_ms)
            .where(*filters)
            .order_by(asc(AuditResultORM.processing_latency_ms))
        ).all()
    )
    avg_latency = round(sum(latencies) / len(latencies), 3) if latencies else 0.0
    p50 = _percentile(latencies, 50)
    p95 = _percentile(latencies, 95)
    p99 = _percentile(latencies, 99)

    # Policy breakdown from persisted violations matching filtered calls
    call_id_subq = select(AuditResultORM.call_id).where(*filters)
    policy_rows = db.execute(
        select(ViolationORM.policy_id, ViolationORM.policy_name, ViolationORM.severity, func.count(ViolationORM.id))
        .where(ViolationORM.call_id.in_(call_id_subq))
        .group_by(ViolationORM.policy_id, ViolationORM.policy_name, ViolationORM.severity)
        .order_by(desc(func.count(ViolationORM.id)))
    ).all()
    policy_breakdown = [
        {"policy_id": pid, "policy_name": pname, "severity": sev, "count": cnt}
        for pid, pname, sev, cnt in policy_rows
    ]

    # Trend by date
    all_for_trend = db.execute(
        select(AuditResultORM.call_timestamp, AuditResultORM.compliance_outcome, AuditResultORM.risk_severity)
        .where(*filters)
        .order_by(asc(AuditResultORM.call_timestamp))
    ).all()
    trend_buckets: Dict[str, Dict[str, int]] = {}
    for ts, outcome, sev in all_for_trend:
        day_key = ts.strftime("%Y-%m-%d") if ts else "unknown"
        bucket = trend_buckets.setdefault(day_key, {"date": day_key, "total": 0, "safe": 0, "flagged": 0, "critical": 0})
        bucket["total"] += 1
        if outcome == "compliant":
            bucket["safe"] += 1
        elif outcome == "non_compliant":
            bucket["flagged"] += 1
        if sev == "critical":
            bucket["critical"] += 1

    # Recent incidents
    recent_incidents = db.scalars(
        select(IncidentORM).order_by(desc(IncidentORM.created_at)).limit(8)
    ).all()

    return {
        "total_calls": total_calls,
        "safe_calls": safe_calls,
        "flagged_calls": flagged_calls,
        "critical_violations": critical_calls,
        "pending_reviews": pending_reviews,
        "invalid_calls": invalid_calls,
        "compliance_rate": compliance_rate,
        "avg_latency_ms": avg_latency,
        "p50_latency_ms": p50,
        "p95_latency_ms": p95,
        "p99_latency_ms": p99,
        "risk_distribution": risk_distribution,
        "processing_status_breakdown": processing_status_breakdown,
        "policy_breakdown": policy_breakdown,
        "violation_trends": list(trend_buckets.values()),
        "recent_incidents": [
            {
                "incident_id": inc.incident_id,
                "call_id": inc.call_id,
                "policy_id": inc.policy_id,
                "policy_name": inc.policy_name,
                "severity": inc.severity,
                "status": inc.status,
                "evidence": inc.evidence,
                "created_at": inc.created_at.isoformat() if inc.created_at else None,
            }
            for inc in recent_incidents
        ],
    }


def _percentile(sorted_vals: List[float], pct: int) -> float:
    if not sorted_vals:
        return 0.0
    idx = int(round((pct / 100.0) * (len(sorted_vals) - 1)))
    idx = max(0, min(len(sorted_vals) - 1, idx))
    return round(sorted_vals[idx], 3)
