"""
Reproducible empirical benchmarking suite for VaaniGuard AI.
Evaluates sequential vs concurrent execution across 100, 1,000, 10,000, and 100,000 calls,
along with precision, recall, F1, critical-policy recall, and system resource metrics.
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import os
import platform
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import psutil
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from sample_data.generate_dataset import generate_synthetic_conversations
from src.core.models import ConversationInput, RiskSeverity, utc_now
from src.database.models import AuditResultORM, Base
from src.database.repository import save_audit_result_tx
from src.database.session import _configure_sqlite_pragma
from src.policies.loader import load_policy_pack
from src.processing.pipeline import evaluate_conversation_async

RESULTS_DIR = Path(__file__).resolve().parent / "results"


def _percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = int(round((pct / 100.0) * (len(sorted_vals) - 1)))
    idx = max(0, min(len(sorted_vals) - 1, idx))
    return round(sorted_vals[idx], 3)


def _compute_classification_metrics(
    predictions: List[Dict[str, Any]],
    ground_truths: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Compare engine outputs strictly against separated ground truth labels."""
    tp = fp = tn = fn = 0
    crit_tp = crit_fn = 0

    for pred, gt in zip(predictions, ground_truths):
        expected_unsafe = gt["expected_outcome"] == "non_compliant"
        actual_unsafe = pred["compliance_outcome"] == "non_compliant"

        if expected_unsafe and actual_unsafe:
            tp += 1
        elif not expected_unsafe and actual_unsafe:
            fp += 1
        elif expected_unsafe and not actual_unsafe:
            fn += 1
        else:
            tn += 1

        if gt["expected_severity"] == "critical":
            if pred["risk_severity"] == "critical":
                crit_tp += 1
            else:
                crit_fn += 1

    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 0.0
    recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 0.0
    f1 = round((2 * precision * recall) / (precision + recall), 4) if (precision + recall) > 0 else 0.0
    critical_recall = round(crit_tp / (crit_tp + crit_fn), 4) if (crit_tp + crit_fn) > 0 else 1.0

    return {
        "true_positives": tp,
        "false_positives": fp,
        "true_negatives": tn,
        "false_negatives": fn,
        "precision": precision,
        "recall": recall,
        "f1_score": f1,
        "critical_policy_recall": critical_recall,
        "critical_tp": crit_tp,
        "critical_fn": crit_fn,
    }


async def _run_sequential(convs: List[ConversationInput], pack) -> Dict[str, Any]:
    latencies: List[float] = []
    preds: List[Dict[str, Any]] = []
    errors = 0
    t0 = time.perf_counter()
    for c in convs:
        try:
            audit, _ = await evaluate_conversation_async(c, pack)
            latencies.append(audit.processing_latency_ms)
            preds.append({
                "compliance_outcome": audit.compliance_outcome.value,
                "risk_severity": audit.risk_severity.value,
                "invariant_failures": sum(1 for k in audit.invariant_checks if not k.passed),
            })
        except Exception:
            errors += 1
    duration = max(1e-6, time.perf_counter() - t0)
    lat_sorted = sorted(latencies)
    return {
        "mode": "sequential_baseline",
        "duration_seconds": round(duration, 4),
        "calls_per_sec": round(len(convs) / duration, 2),
        "p50_ms": _percentile(lat_sorted, 50),
        "p95_ms": _percentile(lat_sorted, 95),
        "p99_ms": _percentile(lat_sorted, 99),
        "errors": errors,
        "predictions": preds,
    }


async def _run_concurrent_with_persistence(
    convs: List[ConversationInput],
    pack,
    worker_count: int,
    persist_db: bool = True,
) -> Dict[str, Any]:
    latencies: List[float] = []
    preds: List[Dict[str, Any]] = []
    errors = 0
    duplicates = 0
    inv_violations = 0

    tmp_dir = tempfile.TemporaryDirectory()
    db_path = Path(tmp_dir.name) / "bench.db"
    engine = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
    event.listen(engine, "connect", _configure_sqlite_pragma)
    Base.metadata.create_all(bind=engine)
    SessionMaker = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    queue: asyncio.Queue[int] = asyncio.Queue()
    for idx in range(len(convs)):
        queue.put_nowait(idx)

    ordered_preds: List[Dict[str, Any] | None] = [None] * len(convs)
    db_lock = asyncio.Lock()

    async def worker():
        nonlocal errors, duplicates, inv_violations
        while True:
            try:
                idx = queue.get_nowait()
            except asyncio.QueueEmpty:
                break
            try:
                c = convs[idx]
                audit, idem_key = await evaluate_conversation_async(c, pack)
                latencies.append(audit.processing_latency_ms)
                inv_fail = sum(1 for k in audit.invariant_checks if not k.passed)
                inv_violations += inv_fail

                if persist_db:
                    # Batch / serialized transaction write to SQLite WAL
                    async with db_lock:
                        with SessionMaker() as db:
                            _, is_dup = save_audit_result_tx(db, audit, idem_key, events=c.events)
                            if is_dup:
                                duplicates += 1

                ordered_preds[idx] = {
                    "compliance_outcome": audit.compliance_outcome.value,
                    "risk_severity": audit.risk_severity.value,
                    "invariant_failures": inv_fail,
                }
            except Exception:
                errors += 1
            finally:
                queue.task_done()

    t0 = time.perf_counter()
    workers = [asyncio.create_task(worker()) for _ in range(worker_count)]
    await asyncio.gather(*workers)
    duration = max(1e-6, time.perf_counter() - t0)

    engine.dispose()
    tmp_dir.cleanup()

    lat_sorted = sorted(latencies)
    preds = [p for p in ordered_preds if p is not None]
    return {
        "mode": f"concurrent_{worker_count}w_{'wal_db' if persist_db else 'memory_only'}",
        "duration_seconds": round(duration, 4),
        "calls_per_sec": round(len(convs) / duration, 2),
        "p50_ms": _percentile(lat_sorted, 50),
        "p95_ms": _percentile(lat_sorted, 95),
        "p99_ms": _percentile(lat_sorted, 99),
        "errors": errors,
        "duplicates": duplicates,
        "invariant_violations": inv_violations,
        "predictions": preds,
    }


async def run_single_benchmark_suite(
    sizes: List[int],
    worker_count: int = 4,
    persist_files: bool = True,
    skip_db_for_100k: bool = False,
) -> Dict[str, Any]:
    pack = load_policy_pack()
    proc = psutil.Process(os.getpid())
    suite_runs: List[Dict[str, Any]] = []

    for n in sizes:
        items = generate_synthetic_conversations(count=n, seed=42, include_adversarial=True, id_prefix=f"BENCH{n}")
        convs = [ConversationInput.model_validate(item["conversation"]) for item in items]
        gts = [item["ground_truth"] for item in items]

        # Compare sequential baseline on <= 10000 calls (for 100k, run sequential on 1000-call slice for baseline CPS comparison)
        print(f"[benchmark] Running dataset size={n} (workers={worker_count})...", flush=True)
        seq_res = await _run_sequential(convs if n <= 10000 else convs[:1000], pack)
        use_db = not (skip_db_for_100k and n >= 100000)
        conc_res = await _run_concurrent_with_persistence(convs, pack, worker_count=worker_count, persist_db=use_db)
        print(f"[benchmark] Completed size={n}: seq={seq_res['calls_per_sec']} cps, conc={conc_res['calls_per_sec']} cps ({conc_res['duration_seconds']}s)", flush=True)
        metrics = _compute_classification_metrics(conc_res["predictions"], gts)

        rss_mb = round(proc.memory_info().rss / (1024 * 1024), 2)
        run_entry = {
            "dataset_size": n,
            "worker_count": worker_count,
            "persisted_to_sqlite": use_db,
            "sequential_baseline": {k: v for k, v in seq_res.items() if k != "predictions"},
            "concurrent_optimized": {k: v for k, v in conc_res.items() if k != "predictions"},
            "accuracy_metrics": metrics,
            "memory_rss_mb": rss_mb,
            "required_daily_avg_cps": 1.16,
            "ten_x_burst_target_cps": 11.6,
            "meets_10x_target": conc_res["calls_per_sec"] >= 11.6,
        }
        suite_runs.append(run_entry)

    report = {
        "benchmark_id": f"BENCH-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}",
        "executed_at": utc_now().isoformat(),
        "environment": {
            "os": platform.platform(),
            "python_version": platform.python_version(),
            "cpu_count": os.cpu_count(),
            "worker_count": worker_count,
            "gemini_enabled": False,
            "note": "Core deterministic + FSM + invariant pipeline measured offline without external LLM latency.",
        },
        "runs": suite_runs,
    }

    if persist_files:
        RESULTS_DIR.mkdir(parents=True, exist_ok=True)
        json_path = RESULTS_DIR / f"{report['benchmark_id']}.json"
        csv_path = RESULTS_DIR / f"{report['benchmark_id']}.csv"
        json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

        with csv_path.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.writer(fh)
            writer.writerow([
                "dataset_size", "worker_count", "persisted_to_sqlite",
                "seq_cps", "conc_cps", "duration_sec",
                "p50_ms", "p95_ms", "p99_ms",
                "error_rate", "invariant_violations",
                "precision", "recall", "f1_score", "critical_policy_recall", "memory_rss_mb",
            ])
            for r in suite_runs:
                c = r["concurrent_optimized"]
                s = r["sequential_baseline"]
                a = r["accuracy_metrics"]
                err_rate = round(c["errors"] / max(1, r["dataset_size"]), 5)
                writer.writerow([
                    r["dataset_size"], r["worker_count"], r["persisted_to_sqlite"],
                    s["calls_per_sec"], c["calls_per_sec"], c["duration_seconds"],
                    c["p50_ms"], c["p95_ms"], c["p99_ms"],
                    err_rate, c["invariant_violations"],
                    a["precision"], a["recall"], a["f1_score"], a["critical_policy_recall"],
                    r["memory_rss_mb"],
                ])

    return report


def main():
    parser = argparse.ArgumentParser(description="VaaniGuard AI Empirical Benchmark Runner")
    parser.add_argument("--sizes", nargs="+", type=int, default=[100, 1000, 10000])
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--skip-db-100k", action="store_true")
    args = parser.parse_args()

    result = asyncio.run(
        run_single_benchmark_suite(
            sizes=args.sizes,
            worker_count=args.workers,
            persist_files=True,
            skip_db_for_100k=args.skip_db_100k,
        )
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
