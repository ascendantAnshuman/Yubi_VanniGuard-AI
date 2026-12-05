"""SQLAlchemy ORM models with strict uniqueness constraints and audit traceability."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.core.models import utc_now
from src.database.session import Base


class AuditResultORM(Base):
    __tablename__ = "audit_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    call_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    customer_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    call_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    processing_status: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    risk_severity: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    compliance_outcome: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    classification_reasons: Mapped[List[str]] = mapped_column(JSON, default=list)
    recommended_remediation: Mapped[List[str]] = mapped_column(JSON, default=list)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    violation_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    state_timeline: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)
    final_states: Mapped[List[str]] = mapped_column(JSON, default=list)
    identity_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_status: Mapped[str] = mapped_column(String(32), default="missing")
    invariant_checks: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)
    semantic_status: Mapped[str] = mapped_column(String(32), default="disabled")
    semantic_findings: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)
    redacted_transcript: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)
    processing_latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
    audited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=utc_now)

    violations: Mapped[List["ViolationORM"]] = relationship(
        back_populates="audit", cascade="all, delete-orphan"
    )


class ViolationORM(Base):
    __tablename__ = "violations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    violation_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    call_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("audit_results.call_id", ondelete="CASCADE"), index=True, nullable=False
    )
    policy_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    policy_name: Mapped[str] = mapped_column(String(256), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    evidence: Mapped[str] = mapped_column(Text, nullable=False)
    seq_refs: Mapped[List[int]] = mapped_column(JSON, default=list)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    audit: Mapped[AuditResultORM] = relationship(back_populates="violations")


class IncidentORM(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    incident_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    call_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    violation_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    policy_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    policy_name: Mapped[str] = mapped_column(String(256), nullable=False)
    severity: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    evidence: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), index=True, default="open", nullable=False)
    assigned_reviewer: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    review_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    remediation: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class ProcessingJobORM(Base):
    __tablename__ = "processing_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    call_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class ProcessedEventORM(Base):
    __tablename__ = "processed_events"
    __table_args__ = (UniqueConstraint("call_id", "event_id", name="uq_call_event"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    call_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    event_id: Mapped[str] = mapped_column(String(128), nullable=False)
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class PolicyStateORM(Base):
    __tablename__ = "policy_states"

    policy_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    severity: Mapped[str] = mapped_column(String(32), nullable=False)
    version: Mapped[str] = mapped_column(String(32), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class PolicyVersionHistoryORM(Base):
    __tablename__ = "policy_version_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    policy_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    version: Mapped[str] = mapped_column(String(32), nullable=False)
    change_summary: Mapped[str] = mapped_column(Text, nullable=False)
    changed_by: Mapped[str] = mapped_column(String(64), default="compliance_admin")
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class AuditLogORM(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    action: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor: Mapped[str] = mapped_column(String(64), default="system")
    target_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    details: Mapped[str] = mapped_column(Text, nullable=False)
    policy_version: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=utc_now)


class InvariantRunORM(Base):
    __tablename__ = "invariant_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    total_invariants: Mapped[int] = mapped_column(Integer, nullable=False)
    passed_count: Mapped[int] = mapped_column(Integer, nullable=False)
    failed_count: Mapped[int] = mapped_column(Integer, nullable=False)
    results: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=utc_now)
