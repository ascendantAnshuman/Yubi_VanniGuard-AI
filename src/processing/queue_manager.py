"""Bounded concurrent worker queue with backpressure, per-call ordering, and job recovery."""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from typing import Dict, List, Optional

from sqlalchemy import select

from src.core.config import get_settings
from src.core.logging_utils import get_logger
from src.core.models import AuditResult, ConversationInput, ProcessingStatus, utc_now
from src.database.models import AuditResultORM, ProcessingJobORM
from src.database.repository import save_audit_result_tx, upsert_job_status
from src.database.session import get_session_factory
from src.monitoring.metrics import get_runtime_metrics
from src.processing.pipeline import evaluate_conversation_async, load_effective_policy_pack

logger = get_logger("vaaniguard.queue")


class BackpressureError(Exception):
    """Raised when bounded processing queue is at capacity."""


@dataclass
class _QueuedTask:
    job_id: str
    conv: ConversationInput
    future: Optional[asyncio.Future[AuditResult]] = None


class ConcurrentAuditManager:
    """Manages bounded asyncio queue, worker pool, per-call locks, and transactional persistence."""

    def __init__(self, worker_count: int | None = None, queue_max_size: int | None = None):
        settings = get_settings()
        self.worker_count = worker_count or settings.worker_count
        self.queue_max_size = queue_max_size or settings.queue_max_size
        self._queue: asyncio.Queue[_QueuedTask] = asyncio.Queue(maxsize=self.queue_max_size)
        self._workers: List[asyncio.Task] = []
        self._call_locks: Dict[str, asyncio.Lock] = {}
        self._locks_guard = asyncio.Lock()
        self._active_workers = 0
        self._running = False

    async def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._recover_unfinished_jobs()
        self._workers = [
            asyncio.create_task(self._worker_loop(i), name=f"audit-worker-{i}")
            for i in range(self.worker_count)
        ]
        logger.info("ConcurrentAuditManager started", extra={"extra_data": {"workers": self.worker_count}})

    async def stop(self) -> None:
        self._running = False
        for w in self._workers:
            w.cancel()
        if self._workers:
            await asyncio.gather(*self._workers, return_exceptions=True)
        self._workers.clear()

    def _recover_unfinished_jobs(self) -> None:
        """Mark stale queued/processing jobs from an interrupted run as recoverable/failed (INV-014)."""
        factory = get_session_factory()
        with factory() as db:
            stale = db.scalars(
                select(ProcessingJobORM).where(ProcessingJobORM.status.in_(["queued", "processing"]))
            ).all()
            for job in stale:
                job.status = "failed"
                job.error_message = "Recovered after process restart before terminal completion"
                job.updated_at = utc_now()
            if stale:
                db.commit()
                logger.warning(
                    "Recovered unfinished jobs on startup",
                    extra={"extra_data": {"count": len(stale)}},
                )

    async def _get_call_lock(self, call_id: str) -> asyncio.Lock:
        async with self._locks_guard:
            lock = self._call_locks.get(call_id)
            if lock is None:
                lock = asyncio.Lock()
                self._call_locks[call_id] = lock
            # Bound memory growth of lock dictionary
            if len(self._call_locks) > 10000:
                unlocked = [k for k, v in self._call_locks.items() if not v.locked()]
                for k in unlocked[:5000]:
                    self._call_locks.pop(k, None)
            return lock

    async def submit_and_wait(self, conv: ConversationInput, timeout: float = 30.0) -> AuditResult:
        """Enqueue a conversation with backpressure and wait for its terminal AuditResult."""
        if not self._running:
            await self.start()

        job_id = f"JOB-{uuid.uuid4().hex[:12].upper()}"
        factory = get_session_factory()
        with factory() as db:
            upsert_job_status(db, job_id=job_id, call_id=conv.call_id, status="queued")

        loop = asyncio.get_running_loop()
        fut: asyncio.Future[AuditResult] = loop.create_future()
        task = _QueuedTask(job_id=job_id, conv=conv, future=fut)

        try:
            self._queue.put_nowait(task)
        except asyncio.QueueFull as exc:
            with factory() as db:
                upsert_job_status(
                    db, job_id=job_id, call_id=conv.call_id, status="failed", error_message="Queue backpressure limit reached"
                )
            raise BackpressureError("Audit queue is currently at capacity; please retry shortly.") from exc

        return await asyncio.wait_for(fut, timeout=timeout)

    async def submit_background(self, conv: ConversationInput) -> str:
        """Enqueue a conversation for asynchronous background auditing and return job_id."""
        if not self._running:
            await self.start()
        job_id = f"JOB-{uuid.uuid4().hex[:12].upper()}"
        factory = get_session_factory()
        with factory() as db:
            upsert_job_status(db, job_id=job_id, call_id=conv.call_id, status="queued")
        task = _QueuedTask(job_id=job_id, conv=conv, future=None)
        try:
            self._queue.put_nowait(task)
        except asyncio.QueueFull as exc:
            with factory() as db:
                upsert_job_status(
                    db, job_id=job_id, call_id=conv.call_id, status="failed", error_message="Queue backpressure limit reached"
                )
            raise BackpressureError("Audit queue is currently at capacity.") from exc
        return job_id

    async def _worker_loop(self, worker_idx: int) -> None:
        while self._running:
            try:
                task = await self._queue.get()
            except asyncio.CancelledError:
                break

            self._active_workers += 1
            try:
                result = await self._process_task(task)
                if task.future and not task.future.done():
                    task.future.set_result(result)
            except Exception as exc:
                logger.error(
                    "Worker failed processing job",
                    extra={"extra_data": {"worker": worker_idx, "job_id": task.job_id, "error": str(exc)}},
                )
                if task.future and not task.future.done():
                    task.future.set_exception(exc)
            finally:
                self._active_workers -= 1
                self._queue.task_done()

    async def _process_task(self, task: _QueuedTask) -> AuditResult:
        conv = task.conv
        call_lock = await self._get_call_lock(conv.call_id or task.job_id)
        factory = get_session_factory()
        metrics = get_runtime_metrics()

        async with call_lock:
            with factory() as db:
                upsert_job_status(db, job_id=task.job_id, call_id=conv.call_id, status="processing")
                pack = load_effective_policy_pack(db)

            try:
                audit, idem_key = await evaluate_conversation_async(conv, pack)

                with factory() as db:
                    orm_row, is_dup = save_audit_result_tx(db, audit, idem_key, events=conv.events)
                    if is_dup:
                        audit.is_duplicate = True
                        audit.processing_status = ProcessingStatus.DUPLICATE
                        # Populate original persisted fields so caller sees authoritative stored outcome
                        audit.risk_severity = audit.risk_severity.__class__(orm_row.risk_severity)
                        audit.compliance_outcome = audit.compliance_outcome.__class__(orm_row.compliance_outcome)
                        audit.risk_score = orm_row.risk_score
                        upsert_job_status(db, job_id=task.job_id, call_id=conv.call_id, status="duplicate")
                        metrics.record_completion(audit.processing_latency_ms, "duplicate")
                    else:
                        terminal = "invalid" if audit.processing_status == ProcessingStatus.INVALID else "completed"
                        upsert_job_status(db, job_id=task.job_id, call_id=conv.call_id, status=terminal)
                        metrics.record_completion(audit.processing_latency_ms, terminal)

                return audit
            except Exception as exc:
                with factory() as db:
                    upsert_job_status(
                        db, job_id=task.job_id, call_id=conv.call_id, status="failed", error_message=str(exc)
                    )
                metrics.record_completion(0.0, "failed")
                raise

    def queue_stats(self) -> dict:
        return get_runtime_metrics().snapshot(
            queue_depth=self._queue.qsize(),
            queue_capacity=self.queue_max_size,
            active_workers=self._active_workers,
        )


_manager: ConcurrentAuditManager | None = None


def get_audit_manager() -> ConcurrentAuditManager:
    global _manager
    if _manager is None:
        _manager = ConcurrentAuditManager()
    return _manager
