"""
One-command end-to-end execution script for VaaniGuard AI.
1. Initializes database & environment
2. Loads sample_data/sample_conversations.json
3. Audits all sample conversations via ConcurrentAuditManager
4. Runs full system invariant verification (INV-001..INV-015)
5. Writes reports/sample_evaluation_summary.json and .md
6. Optionally launches the production FastAPI + React web server (--serve)
"""

from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import sys
import time
from pathlib import Path

from benchmarks.run_benchmarks import _compute_classification_metrics
from sample_data.generate_dataset import write_default_datasets
from src.core.config import get_settings
from src.core.models import ConversationInput, utc_now
from src.database.repository import get_dashboard_summary
from src.database.session import get_session_factory, init_engine
from src.invariant_engine.runner import run_system_invariant_audit
from src.processing.queue_manager import ConcurrentAuditManager

ROOT = Path(__file__).resolve().parent.parent


async def run_sample_pipeline() -> dict:
    t0 = time.perf_counter()
    settings = get_settings()
    init_engine(settings.database_url)

    sample_path = ROOT / "sample_data" / "sample_conversations.json"
    if not sample_path.exists():
        write_default_datasets()

    raw_items = json.loads(sample_path.read_text(encoding="utf-8"))
    convs = [ConversationInput.model_validate(item["conversation"]) for item in raw_items]
    gts = [item["ground_truth"] for item in raw_items]

    mgr = ConcurrentAuditManager(worker_count=settings.worker_count, queue_max_size=settings.queue_max_size)
    await mgr.start()
    try:
        results = await asyncio.gather(*(mgr.submit_and_wait(c) for c in convs))
    finally:
        await mgr.stop()

    elapsed_sec = round(time.perf_counter() - t0, 3)

    preds = [
        {
            "compliance_outcome": r.compliance_outcome.value,
            "risk_severity": r.risk_severity.value,
        }
        for r in results
    ]
    eval_metrics = _compute_classification_metrics(preds, gts)

    with get_session_factory()() as db:
        inv_report = run_system_invariant_audit(db)
        dash = get_dashboard_summary(db)

    summary = {
        "generated_at": utc_now().isoformat(),
        "sample_dataset": str(sample_path.relative_to(ROOT)),
        "sample_count": len(results),
        "execution_seconds": elapsed_sec,
        "throughput_calls_per_sec": round(len(results) / max(0.001, elapsed_sec), 2),
        "evaluation_metrics": eval_metrics,
        "invariant_verification": {
            "total": inv_report["total_invariants"],
            "passed": inv_report["passed_count"],
            "failed": inv_report["failed_count"],
        },
        "persisted_dashboard_totals": {
            "total_calls": dash["total_calls"],
            "safe_calls": dash["safe_calls"],
            "flagged_calls": dash["flagged_calls"],
            "critical_violations": dash["critical_violations"],
            "pending_reviews": dash["pending_reviews"],
            "compliance_rate": dash["compliance_rate"],
        },
    }

    reports_dir = ROOT / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)
    (reports_dir / "sample_evaluation_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    md = (
        "# VaaniGuard AI — Sample Evaluation Summary\n\n"
        f"- **Generated At:** {summary['generated_at']}\n"
        f"- **Sample Dataset:** `{summary['sample_dataset']}` ({summary['sample_count']} synthetic conversations)\n"
        f"- **Execution Duration:** {summary['execution_seconds']}s ({summary['throughput_calls_per_sec']} calls/sec)\n"
        f"- **Detection Precision:** {eval_metrics['precision']}\n"
        f"- **Detection Recall:** {eval_metrics['recall']}\n"
        f"- **F1 Score:** {eval_metrics['f1_score']}\n"
        f"- **Critical-Policy Recall:** {eval_metrics['critical_policy_recall']}\n"
        f"- **System Invariants Verified:** {inv_report['passed_count']}/{inv_report['total_invariants']} passed\n"
        f"- **Persisted Calls:** {dash['total_calls']} (Safe: {dash['safe_calls']}, Flagged: {dash['flagged_calls']}, Critical: {dash['critical_violations']})\n"
    )
    (reports_dir / "sample_evaluation_summary.md").write_text(md, encoding="utf-8")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="VaaniGuard AI One-Command Runner")
    parser.add_argument("--serve", action="store_true", help="Start web application server after sample audit")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    summary = asyncio.run(run_sample_pipeline())
    print(json.dumps(summary, indent=2))

    if args.serve:
        print(f"\nVaaniGuard AI available at http://{args.host}:{args.port}")
        subprocess.run(
            [sys.executable, "-m", "uvicorn", "src.main:app", "--host", args.host, "--port", str(args.port)],
            cwd=str(ROOT),
            check=True,
        )


if __name__ == "__main__":
    main()
