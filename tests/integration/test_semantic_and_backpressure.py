"""Tests for bounded queue backpressure, stream simulation, and optional Gemini semantic fallback."""

from __future__ import annotations

import asyncio
from pathlib import Path
from unittest.mock import patch

import pytest

from src.core.models import ConversationInput, SemanticAnalysisStatus
from src.database.session import init_engine
from src.ingestion.normalizer import normalize_conversation
from src.processing.queue_manager import BackpressureError, ConcurrentAuditManager
from src.semantic_engine.gemini_analyzer import analyze_semantically


async def test_queue_backpressure_rejects_excess_load(tmp_path: Path):
    db_file = tmp_path / "backpressure.db"
    init_engine(f"sqlite:///{db_file.as_posix()}")
    mgr = ConcurrentAuditManager(worker_count=1, queue_max_size=1)
    # Mark running without starting workers so queue stays full deterministically
    mgr._running = True
    conv1 = ConversationInput(call_id="BP-1", messages=[{"seq": 0, "speaker": "agent", "text": "Hello"}])
    conv2 = ConversationInput(call_id="BP-2", messages=[{"seq": 0, "speaker": "agent", "text": "Hello"}])

    t1 = asyncio.create_task(mgr.submit_and_wait(conv1, timeout=1.0))
    await asyncio.sleep(0.05)

    with pytest.raises(BackpressureError):
        await mgr.submit_and_wait(conv2, timeout=1.0)

    t1.cancel()
    with pytest.raises(asyncio.CancelledError):
        await t1


async def test_semantic_analyzer_offline_and_timeout_fallback(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from src.core.config import get_settings
    get_settings.cache_clear()

    conv = ConversationInput(
        call_id="SEM-OFF-1",
        use_semantic_analysis=True,
        messages=[{"seq": 0, "speaker": "agent", "text": "My OTP is 123456"}],
    )
    norm = normalize_conversation(conv)
    out = await analyze_semantically(norm)
    assert out.status == SemanticAnalysisStatus.UNAVAILABLE

    # Simulate configured key + timeout failure -> graceful FAILED status
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeKeyForMockedTimeoutTest12345")
    get_settings.cache_clear()

    async def _raise_timeout(*_args, **_kwargs):
        raise asyncio.TimeoutError()

    with patch("src.semantic_engine.gemini_analyzer._call_gemini_structured", side_effect=_raise_timeout):
        out_fail = await analyze_semantically(norm)
        assert out_fail.status == SemanticAnalysisStatus.FAILED
        assert "timed out" in (out_fail.error_message or "").lower()

    get_settings.cache_clear()


def test_stream_simulation_endpoint(isolated_client):
    resp = isolated_client.post("/api/audits/simulate-stream", json={"count": 8, "seed": 77, "include_adversarial": True})
    assert resp.status_code == 200
    data = resp.json()
    assert data["count"] == 8
    dash = isolated_client.get("/api/dashboard/summary").json()
    assert dash["total_calls"] == 8
