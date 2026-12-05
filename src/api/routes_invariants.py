"""Invariant Verification Center routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from src.database.models import InvariantRunORM
from src.database.session import get_db
from src.invariant_engine.checker import INVARIANT_CATALOG
from src.invariant_engine.runner import run_system_invariant_audit

router = APIRouter(prefix="/api/invariants", tags=["Invariants"])


@router.get("")
def get_invariants_status(db: Session = Depends(get_db)):
    latest = db.scalar(select(InvariantRunORM).order_by(desc(InvariantRunORM.executed_at)).limit(1))
    if latest is None:
        return {
            "has_executed": False,
            "run_id": None,
            "executed_at": None,
            "total_invariants": len(INVARIANT_CATALOG),
            "passed_count": 0,
            "failed_count": 0,
            "invariants": [
                {
                    "invariant_id": item["id"],
                    "name": item["name"],
                    "associated_rule": item["rule"],
                    "status": "not_executed",
                    "passed": None,
                    "evidence": "Verification not yet executed in this session.",
                    "verified_at": None,
                }
                for item in INVARIANT_CATALOG
            ],
        }

    return {
        "has_executed": True,
        "run_id": latest.id,
        "executed_at": latest.executed_at.isoformat(),
        "total_invariants": latest.total_invariants,
        "passed_count": latest.passed_count,
        "failed_count": latest.failed_count,
        "invariants": latest.results,
    }


@router.post("/verify")
def trigger_invariant_verification(db: Session = Depends(get_db)):
    return run_system_invariant_audit(db)
