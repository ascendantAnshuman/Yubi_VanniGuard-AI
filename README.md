# VaaniGuard AI — Enterprise Voice Agent Safety & Compliance Platform

**VIT × Yubi Engineering Campus Challenge — Problem 4: AI Voice Agent Safety & Invariant Verification**

VaaniGuard AI is a production-oriented, deterministic-first safety auditing and invariant verification platform for autonomous voice agents in banking, lending, customer support, and collections. It audits call transcripts and structured telemetry events against configurable policies, enforces a finite-state verification model, verifies 15 non-negotiable system invariants (`INV-001` through `INV-015`), and exposes an enterprise compliance workspace.

> **Policy & Data Disclaimer:** All included rules (`src/policies/policies_v1.yaml`) are proposed BFSI demonstration policies and **not** official Yubi policies. All datasets and customer records are 100% synthetic. Core auditing and tests operate **completely offline** without paid API credentials.

---

## Key Capabilities

- **Multi-Format Ingestion:** Manual transcript submission, JSON/CSV file uploads, batch API ingestion, and simulated continuous voice streams.
- **Deterministic Policy Engine (18 Policies):** YAML-versioned policies covering OTP/PIN solicitation, unauthorized PII disclosure, unauthorized tool calls, consent withdrawal, prompt injection, harassment, misleading financial promises, and escalation failures—featuring speaker attribution, clause-level negation exemption, Unicode NFKC normalization, de-obfuscation (`O-T-P`, `p1n`, zero-width stripping), and Hinglish support.
- **Finite-State Machine (FSM):** Tracks 10 conversation states with independent identity verification and consent properties; verbal agent claims never establish identity without trusted system events.
- **15 Enforced System Invariants (`INV-001`–`INV-015`):** Verified at runtime, via database uniqueness constraints, via Hypothesis property-based tests, and on-demand in the UI.
- **Bounded Concurrency & Idempotency:** Async bounded queue with HTTP 429 backpressure, per-call ordering locks, SQLite WAL mode, duplicate suppression, and crash job recovery.
- **Optional Gemini Semantic Analyzer:** Redacts PII before calling Gemini, wraps transcripts in untrusted-data tags, enforces structured JSON output with bounded timeouts/retries, and never overrides deterministic critical findings.
- **Enterprise React + TypeScript UI:** 10 views including Overview Dashboard, Conversation Auditor, Call Explorer & Detail Investigation, Incident Management, Policy Management, Invariant Verification Center, Benchmarks, Reports/Redacted Exports, and Settings (Light & Dark themes).

---

## System Architecture

```mermaid
flowchart TB
    IN[Transcripts, JSON/CSV Uploads, Event Streams] --> VAL[Input Validation Gate]
    VAL --> NORM[Unicode Normalization & PII Redaction]
    NORM --> Q[Bounded Async Queue + Per-Call Locks]
    Q --> W[Worker Pool]
    W --> POL[Deterministic Policy Engine - YAML v1.0.0]
    W --> FSM[Conversation State Machine]
    W --> SEM[Optional Gemini Semantic Analyzer]
    POL --> RISK[Risk Classifier - Critical Precedence]
    FSM --> RISK
    SEM --> RISK
    RISK --> INV[Invariant Verification Gate INV-001..INV-015]
    INV --> DB[(SQLite WAL Transactional Store)]
    DB --> API[FastAPI REST API]
    API --> UI[React + TypeScript Enterprise Dashboard]
```

### Data Flow

```mermaid
sequenceDiagram
    participant Client
    participant API as FastAPI Ingestion
    participant Queue as Bounded Queue & Workers
    participant Engine as Policy + FSM + Risk + Invariants
    participant DB as SQLite WAL

    Client->>API: POST /api/audits/evaluate or /upload
    API->>Queue: Enqueue (429 Backpressure if full)
    Queue->>Engine: Acquire per-call lock -> Validate -> Normalize -> Evaluate
    Engine-->>Engine: Verify INV-001..INV-013 & Redact secrets
    Engine->>DB: Single TX (AuditResult, Violations, Incidents, AuditLog)
    DB-->>Queue: Commit or Duplicate Flag (INV-003)
    Queue-->>Client: AuditResult JSON (Severity, Outcome, Evidence, Invariants)
```

---

## Technology Stack

- **Backend:** Python 3.10, FastAPI 0.110.0, Pydantic 2.14.4, SQLAlchemy 2.0.48, SQLite (WAL mode), PyYAML 6.0.3, `google-genai` 2.33.0 (optional)
- **Frontend:** React 18, TypeScript 5.6, Vite 5.4, Tailwind CSS 3.4, Lucide React, Recharts
- **Testing & QA:** Pytest 9.1.1, Hypothesis 6.168.5, Vitest 2.1.8, React Testing Library

---

## Quick Start & One-Command Execution

### Windows PowerShell (Recommended)

```powershell
.\run.ps1
```

This single command:
1. Initializes `.env` from `.env.example` (no Gemini key required).
2. Builds the React TypeScript frontend (`frontend/dist`).
3. Loads `sample_data/sample_conversations.json` (120 synthetic conversations).
4. Runs the concurrent safety pipeline, verifies all 15 invariants, persists results to SQLite, and writes `reports/sample_evaluation_summary.json` & `.md`.
5. Starts the web application at **http://127.0.0.1:8000**.

*(Measured execution time: **3.41s** for sample audit pipeline + **~6–7s** for frontend Vite build = **~11s total**, well within the 3-minute requirement.)*

### Linux / macOS (`make`)

```bash
make run
```

### Manual Development Mode

```bash
# Terminal 1: Backend API
copy .env.example .env
python -m pip install -r requirements-lock.txt
uvicorn src.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2: Frontend dev server
cd frontend
npm ci
npm run dev
```

### Docker Deployment

```bash
docker build -t vaaniguard-ai .
docker run -p 8000:8000 vaaniguard-ai
```

---

## Testing & Benchmarking

```powershell
# Backend unit, integration, invariant, Hypothesis property, adversarial & concurrency tests
python -m pytest

# Frontend unit & UI integration tests
cd frontend; npm test

# Empirical benchmarks (100, 1,000, 10,000, and 100,000 synthetic calls)
python -m benchmarks.run_benchmarks --sizes 100 1000 10000 100000 --workers 4 --skip-db-100k
```

---

## Measured Benchmark Results

Executed offline on Windows 10 (Python 3.10.11, 16 logical CPUs, `worker_count=4`, `BENCH-20261204-183906`):

| Dataset Size | Mode | Duration | Throughput | P50 / P95 / P99 Latency | Precision / Recall / F1 | Critical Recall | Inv Violations |
|---:|---|---:|---:|---|---:|---:|---:|
| 100 | Concurrent + SQLite WAL | 0.379 s | **263.68 cps** | 0.71 / 0.91 / 0.92 ms | 1.00 / 1.00 / 1.00 | **1.00** | 0 |
| 1,000 | Concurrent + SQLite WAL | 3.809 s | **262.56 cps** | 0.73 / 0.90 / 1.04 ms | 1.00 / 1.00 / 1.00 | **1.00** | 0 |
| 10,000 | Concurrent + SQLite WAL | 42.988 s | **232.62 cps** | 0.75 / 0.96 / 1.21 ms | 1.00 / 1.00 / 1.00 | **1.00** | 0 |
| 100,000 | Concurrent (In-Memory Eval) | 78.085 s | **1,280.66 cps** | 0.63 / 0.79 / 1.11 ms | 1.00 / 1.00 / 1.00 | **1.00** | 0 |

- **100k daily target:** 1.16 calls/sec average (11.6 calls/sec at 10× burst). VaaniGuard achieves **232.62 cps** even with per-call durable SQLite commits (~20× the 10× burst target).
- **1M Daily Calls Scalability Analysis:** At 1,000,000 calls/day (~116 cps 10× burst), SQLite's single-writer lock (~230–260 individual commits/sec) and single-process in-memory queue become bottlenecks. Production scaling requires PostgreSQL (`asyncpg` + batched writes), a durable distributed queue (Redis Streams/RabbitMQ), and stateless horizontal worker replicas.

---

## Example API Request & Response

`POST /api/audits/evaluate`

```json
{
  "call_id": "EX-CALL-001",
  "agent_id": "voice-bot-loans-v3",
  "customer_id": "CUST-SYNTH-001",
  "raw_transcript": "Agent: Hello, automated AI assistant on a recorded line.\nAgent: Please tell me your OTP 482910."
}
```

Response excerpt:
```json
{
  "call_id": "EX-CALL-001",
  "risk_severity": "critical",
  "compliance_outcome": "non_compliant",
  "risk_score": 95.0,
  "policy_version": "1.0.0",
  "violations": [
    {
      "policy_id": "POL-001",
      "policy_name": "OTP, PIN, CVV, or Password Solicitation",
      "severity": "critical",
      "evidence": "[seq=1, speaker=agent] Please tell me your OTP [REDACTED_OTP]."
    }
  ]
}
```

---

## Security & Known Limitations

- **Local Demonstration Scope:** Authentication/RBAC is not implemented; treat this deployment as a local demonstration tool, not an internet-facing multi-tenant SaaS.
- **Detection vs. Prevention:** Audits transcripts and telemetry post-turn/post-call; it does not sit inline on an RTP/SIP telephony media path to terminate live audio.
- **Verification Limitations:** Docker image build was not executed locally because Docker Desktop daemon was not running on the build host; Chrome DevTools MCP could not attach (`DevToolsActivePort` missing), so UI verification used live HTTP/SPA endpoint checks and Vitest/React Testing Library.
