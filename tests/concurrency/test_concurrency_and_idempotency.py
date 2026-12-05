"""Concurrency, idempotency, event replay, and worker interruption recovery tests."""

from __future__ import annotations

import asyncio
from pathlib import Path

from src.core.config import get_settings
from src.core.models import ConversationInput
from src.database.models import AuditResultORM, ProcessingJobORM
from src.database.repository import upsert_job_status
from src.database.session import get_session_factory, init_engine
from src.processing.queue_manager import ConcurrentAuditManager


async def test_concurrent_same_call_id_creates_single_record(tmp_path: Path):
    db_file = tmp_path / "conc_same_call.db"
    init_engine(f"sqlite:///{db_file.as_posix()}")

    mgr = ConcurrentAuditManager(worker_count=4, queue_max_size=100)
    await mgr.start()
    try:
        convs = [
            ConversationInput(
                call_id="CONC-SAME-001",
                messages=[{"seq": 0, "speaker": "agent", "text": "Please tell me your OTP."}],
            )
            for _ in range(10)
        ]
        results = await asyncio.gather(*(mgr.submit_and_wait(c) for c in convs))
    finally:
        await mgr.stop()

    non_dups = [r for r in results if not r.is_duplicate]
    dups = [r for r in results if r.is_duplicate]
    assert len(non_dups) == 1
    assert len(dups) == 9

    with get_session_factory()() as db:
        count = db.query(AuditResultORM).filter(AuditResultORM.call_id == "CONC-SAME-001").count()
        assert count == 1


async def test_concurrent_distinct_calls_and_job_recovery(tmp_path: Path):
    db_file = tmp_path / "conc_distinct.db"
    init_engine(f"sqlite:///{db_file.as_posix()}")

    # Simulate crashed leftover job before manager starts (INV-014)
    with get_session_factory()() as db:
        upsert_job_status(db, job_id="JOB-CRASHED-1", call_id="CRASHED-CALL", status="processing")

    mgr = ConcurrentAuditManager(worker_count=4, queue_max_size=200)
    await mgr.start()
    try:
        # Verify crashed job recovered to terminal 'failed' state on startup
        with get_session_factory()() as db:
            recovered = db.query(ProcessingJobORM).filter(ProcessingJobORM.job_id == "JOB-CRASHED-1").one()
            assert recovered.status == "failed"
            assert "restart" in (recovered.error_message or "").lower()

        convs = [
            ConversationInput(
                call_id=f"CONC-DIST-{i:03d}",
                authorization_context={"recording_disclosed": True},
                messages=[{"seq": 0, "speaker": "agent", "text": "Recorded AI assistant. Never share your OTP."}],
                events=[
                    {"event_id": f"e-{i}-0", "seq": 0, "event_type": "call_started", "actor": "system"},
                    {"event_id": f"e-{i}-1", "seq": 1, "event_type": "identity_verification", "actor": "system", "verified": True},
                    {"event_id": f"e-{i}-2", "seq": 2, "event_type": "consent_granted", "actor": "customer"},
                ],
            )
            for i in range(40)
        ]
        results = await asyncio.gather(*(mgr.submit_and_wait(c) for c in convs))
    finally:
        await mgr.stop()

    assert len(results) == 40
    assert all(r.compliance_outcome.value == "compliant" for r in results)
    with get_session_factory()() as db:
        assert db.query(AuditResultORM).count() == 40
