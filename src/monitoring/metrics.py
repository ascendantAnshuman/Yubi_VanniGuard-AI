"""Runtime throughput, latency percentiles, queue depth, and process memory metrics."""

from __future__ import annotations

import os
import threading
import time
from collections import deque
from typing import Deque, Dict, List

import psutil


class RuntimeMetrics:
    """Thread-safe runtime telemetry tracker using real measured timings."""

    def __init__(self, max_samples: int = 5000):
        self._lock = threading.Lock()
        self._started_at = time.perf_counter()
        self._latencies_ms: Deque[float] = deque(maxlen=max_samples)
        self._processed_total = 0
        self._duplicate_total = 0
        self._failed_total = 0
        self._invalid_total = 0
        self._recent_timestamps: Deque[float] = deque(maxlen=5000)

    def record_completion(self, latency_ms: float, status: str) -> None:
        now = time.perf_counter()
        with self._lock:
            self._latencies_ms.append(latency_ms)
            self._recent_timestamps.append(now)
            if status == "duplicate":
                self._duplicate_total += 1
            elif status == "failed":
                self._failed_total += 1
            elif status == "invalid":
                self._invalid_total += 1
            else:
                self._processed_total += 1

    def snapshot(self, queue_depth: int = 0, queue_capacity: int = 2000, active_workers: int = 0) -> Dict:
        now = time.perf_counter()
        with self._lock:
            samples = sorted(self._latencies_ms)
            recent_60s = sum(1 for t in self._recent_timestamps if now - t <= 60.0)
            throughput_cps = round(recent_60s / min(60.0, max(1.0, now - self._started_at)), 3)
            p50 = _pct(samples, 50)
            p95 = _pct(samples, 95)
            p99 = _pct(samples, 99)
            avg = round(sum(samples) / len(samples), 3) if samples else 0.0
            proc = psutil.Process(os.getpid())
            rss_mb = round(proc.memory_info().rss / (1024 * 1024), 2)
            return {
                "uptime_seconds": round(now - self._started_at, 1),
                "processed_total": self._processed_total,
                "duplicate_total": self._duplicate_total,
                "failed_total": self._failed_total,
                "invalid_total": self._invalid_total,
                "throughput_calls_per_sec": throughput_cps,
                "avg_latency_ms": avg,
                "p50_latency_ms": p50,
                "p95_latency_ms": p95,
                "p99_latency_ms": p99,
                "queue_depth": queue_depth,
                "queue_capacity": queue_capacity,
                "queue_utilization_pct": round((queue_depth / max(1, queue_capacity)) * 100.0, 2),
                "active_workers": active_workers,
                "memory_rss_mb": rss_mb,
            }


def _pct(sorted_vals: List[float], pct: int) -> float:
    if not sorted_vals:
        return 0.0
    idx = int(round((pct / 100.0) * (len(sorted_vals) - 1)))
    idx = max(0, min(len(sorted_vals) - 1, idx))
    return round(sorted_vals[idx], 3)


_metrics = RuntimeMetrics()


def get_runtime_metrics() -> RuntimeMetrics:
    return _metrics
