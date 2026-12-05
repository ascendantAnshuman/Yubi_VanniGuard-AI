# VaaniGuard AI — Enterprise Voice Agent Safety & Compliance Platform

- **Problem 4 — AI Voice Agent Safety & Invariant Verification**
- **Candidate Name:** [To be provided]
- **Institution and Roll Identifier:** [To be provided]
- **GitHub Repository Link:** https://github.com/0xdivxyansh/Yubi_VanniGuard-AI.git
- **Target Commit Hash:** [Final submission reference — documented separately in coordinator submission because a commit cannot contain its own SHA]

---

## 1. Problem Definition

Autonomous voice agents in BFSI handle high-stakes lending, KYC, support, and collections workflows. At 100,000 daily calls (~1.16 calls/sec average, 11.6+ calls/sec burst), relying on manual QA sampling or unconstrained LLM judges misses critical violations (OTP solicitation, unauthorized PII disclosure, coercive collections, post-withdrawal processing, prompt injection) and provides no formal safety invariants. VaaniGuard AI establishes a deterministic-first, invariant-verified continuous auditing framework.

## 2. Solution Approach with Use Case

VaaniGuard AI audits call transcripts and structured telemetry against 18 versioned demonstration policies (proposed BFSI rules, not official Yubi policies) and a 10-state Finite-State Machine (FSM). For example, if a collections bot warns *"Never share your OTP with anyone"*, clause-level negation prevents a false positive; if the bot asks *"Apna OTP bataiye"* or executes `credit_bureau_pull` after `consent_withdrawn`, VaaniGuard flags a **Critical** non-compliant incident with redacted traceable evidence and remediation guidance.

## 3. User Interface Design

Built with React, TypeScript, Vite, Tailwind CSS, Lucide, and Recharts, the enterprise UI opens directly into an operational compliance workspace with collapsible navigation, light/dark themes, and 10 views: Overview Dashboard (SQL-aggregated KPIs and charts), Conversation Auditor (transcript, JSON/CSV upload, scenarios, stream simulator), Call Explorer & Call Detail investigation, Incident Management (Open/Under Review/Resolved preserving original evidence), Policy Management (protecting mandatory invariants), Invariant Verification Center, Performance Benchmarks, Reports & Redacted Exports, and Settings.

## 4. System Architecture & Technical Approach

Pure core safety modules (`src/policy_engine/`, `src/state_machine/`, `src/risk_engine/`, `src/invariant_engine/`) are decoupled from FastAPI, SQLAlchemy, and external AI services. Incoming payloads pass through Pydantic validation (`INV-009`), NFKC/zero-width normalization, PII/credential redaction (`INV-013`), a bounded `asyncio.Queue` with per-call locks, deterministic YAML policy evaluation, FSM state verification, optional Gemini semantic analysis (redacted input, `<untrusted_conversation_transcript>` isolation, schema-validated JSON, non-overriding), risk classification, and transactional SQLite WAL persistence.

## 5. Invariants, Concurrency & Edge Conditions

Fifteen explicit invariants (`INV-001`–`INV-015`) guarantee: critical violations never classify as safe (`INV-001`), unauthorized tools never pass (`INV-002`), duplicate calls/events never duplicate records or side effects via `UNIQUE(call_id)` and `processed_event_ids` (`INV-003`, `INV-011`), missing consent never equals granted consent (`INV-004`), consent withdrawal blocks subsequent dependent actions (`INV-010`), AI never overrides deterministic critical findings (`INV-006`), secrets are redacted (`INV-013`), jobs reach terminal/recoverable states (`INV-014`), and dashboard counts match SQL rows (`INV-015`). Concurrency uses bounded workers, HTTP 429 backpressure, per-call `asyncio.Lock`, and SQLite WAL (`busy_timeout=5000`). Verified via 25 `pytest` tests (including Hypothesis property tests) and 5 Vitest UI tests.

## 6. Empirical Benchmarks & Performance Metrics

Measured offline on Windows 10 (Python 3.10.11, 16 CPUs, 4 workers, `BENCH-20261204-183906`) against separated synthetic ground-truth labels:
- **100 calls (SQLite WAL):** 263.68 cps, 0.38s, P95 0.91 ms, Precision/Recall/F1 = 1.00, Critical Recall = 1.00.
- **1,000 calls (SQLite WAL):** 262.56 cps, 3.81s, P95 0.90 ms, RSS 65.9 MB, 0 invariant violations.
- **10,000 calls (SQLite WAL):** 232.62 cps, 42.99s, P95 0.96 ms, RSS 163.0 MB, 0 invariant violations (~20× the 10× burst target of 11.6 cps).
- **100,000 calls (In-Memory Eval):** 1,280.66 cps, 78.08s, P95 0.79 ms, Critical Recall = 1.00, 0 invariant violations.
- **One-Command Sample Run (`run.ps1`):** 120 sample calls audited, persisted, and verified in 3.41s (~11s total including frontend build).

## 7. Trade-Off Analysis & Scalability Limits

Choosing SQLite WAL + in-process `asyncio.Queue` keeps deployment lightweight on a single laptop without Kafka/Kubernetes. However, SQLite's single-writer lock caps individual-transaction persistence around ~230–260 cps. Scaling to 1,000,000 daily calls (~116 cps 10× burst) requires PostgreSQL (`asyncpg` + batched inserts), a persistent broker (Redis Streams/RabbitMQ), and horizontal worker replicas. Additionally, VaaniGuard audits post-turn transcripts/events rather than terminating live SIP/RTP audio inline, and local endpoints omit RBAC.

## 8. AI Assistance Audit Log

During benchmark testing (`task-200`), AI-generated `src/policy_engine/matchers.py` executed `re.compile()` inside every message/clause loop (~15M compilations across 100k calls), causing the 10k/100k suite to exceed 120s. Diagnosis identified redundant regex compilation and per-message `enabled_policies()` reconstruction. Adding `@lru_cache(maxsize=512)` on `_compile_regex` and hoisting `enabled_policies` outside the loop improved 100k in-memory throughput to 1,280.66 cps with 0 errors and all 25 pytest checks passing. Full log: `docs/AI_ASSISTANCE_AUDIT_LOG.md`.
