"""Benchmark results and live benchmark execution routes."""

from __future__ import annotations

import json
from pathlib import Path
from typing import List

from fastapi import APIRouter
from pydantic import BaseModel, Field

from benchmarks.run_benchmarks import run_single_benchmark_suite

router = APIRouter(prefix="/api/benchmarks", tags=["Benchmarks"])

RESULTS_DIR = Path(__file__).resolve().parent.parent.parent / "benchmarks" / "results"


class LiveBenchmarkRequest(BaseModel):
    dataset_size: int = Field(default=100, ge=25, le=2000)
    worker_count: int = Field(default=4, ge=1, le=16)


@router.get("")
def list_benchmarks():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(RESULTS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    runs: List[dict] = []
    for f in files[:20]:
        try:
            runs.append(json.loads(f.read_text(encoding="utf-8")))
        except Exception:
            continue
    return {"runs": runs}


@router.post("/run")
async def execute_live_benchmark(req: LiveBenchmarkRequest):
    result = await run_single_benchmark_suite(
        sizes=[req.dataset_size],
        worker_count=req.worker_count,
        persist_files=True,
    )
    return result
