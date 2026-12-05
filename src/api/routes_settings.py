"""System settings, health, and non-secret configuration routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.database.session import get_db
from src.processing.queue_manager import get_audit_manager

router = APIRouter(prefix="/api", tags=["Settings"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    stats = get_audit_manager().queue_stats()
    return {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if db_ok else "error",
        "gemini_available": get_settings().gemini_configured,
        "runtime_metrics": stats,
    }


@router.get("/settings")
def get_public_settings(db: Session = Depends(get_db)):
    settings = get_settings()
    health = health_check(db)
    return {
        **settings.public_summary(),
        "system_health": health,
        "notice": "Local demonstration mode (no external authentication enabled; synthetic data only).",
    }
