"""Dashboard overview routes returning real persisted aggregate statistics (INV-015)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from src.database.repository import get_dashboard_summary
from src.database.session import get_db
from src.processing.queue_manager import get_audit_manager

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary")
def dashboard_summary(
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    summary = get_dashboard_summary(
        db,
        start_date=start_date,
        end_date=end_date,
        severity_filter=severity,
    )
    runtime = get_audit_manager().queue_stats()
    summary["runtime_metrics"] = runtime
    return summary
