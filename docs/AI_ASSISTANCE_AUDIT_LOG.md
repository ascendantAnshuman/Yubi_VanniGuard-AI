# AI Assistance Audit Log — VaaniGuard AI

This log documents genuine issues, incorrect assumptions, and performance defects discovered and resolved during AI-assisted development of VaaniGuard AI. No entries were fabricated.

---

## Entry 1: Python Empty-Dict Truthiness Defect in Policy Evaluation Helper

- **AI Tool Used:** Antigravity Agent (Gemini 4 Hydrogen)
- **Development Task:** Implementing unit tests for `POL-014` (Missing Recording / AI Disclosure) in `tests/unit/test_policy_engine.py`.
- **Generated Implementation:**
  ```python
  authorization_context=auth_ctx or {"recording_disclosed": True}
  ```
- **Identified Mistake / Incorrect Assumption:** Assumed `auth_ctx or default` would only apply the default when `auth_ctx` was `None`. In Python, `{}` is falsy, so passing `auth_ctx={}` silently substituted `{"recording_disclosed": True}`.
- **Evidence of the Issue:** `pytest` run `task-105` failed on `tests/unit/test_policy_engine.py::test_missing_recording_disclosure_caught`: `assert any(f.policy_id == "POL-014" for f in findings)` evaluated to `False`.
- **Technical Diagnosis:** Because `{}` evaluated to `False`, `POL-014` saw `recording_disclosed=True` and bypassed disclosure checking.
- **Implemented Correction:** Replaced truthiness fallback with explicit `None` check in `tests/unit/test_policy_engine.py`:
  ```python
  authorization_context=auth_ctx if auth_ctx is not None else {"recording_disclosed": True}
  ```
- **Regression Test & Verification Result:** Re-ran `python -m pytest` — `test_missing_recording_disclosure_caught` passed and remained passing in the full 25-test run.

---

## Entry 2: Starlette 0.36.3 / HTTPX 0.29.0 `TestClient` & `BlockingPortal` Incompatibility

- **AI Tool Used:** Antigravity Agent
- **Development Task:** Building isolated FastAPI integration, invariant, and adversarial test suites (`tests/conftest.py`).
- **Generated Implementation:** Used Starlette's `TestClient(app)` directly, then replaced it with `self._portal.call(self._client.post, url, **kwargs)`.
- **Identified Mistake / Incorrect Assumption:**
  1. `starlette==0.36.3` (paired with `fastapi==0.110.0`) passes `app=app` to `httpx.Client.__init__()`, which was removed in `httpx==0.29.0` (required by `google-genai==2.33.0`).
  2. When building `_ASGISyncClient`, `anyio.BlockingPortal.call()` only accepts positional arguments, not keyword arguments (`json=...`, `files=...`).
- **Evidence of the Issue:** `task-105` failed with `TypeError: Client.__init__() got an unexpected keyword argument 'app'`, and `task-115` failed with `TypeError: BlockingPortal.call() got an unexpected keyword argument 'json'`.
- **Technical Diagnosis:** `httpx.ASGITransport(app=app)` is the supported ASGI test transport for modern `httpx`, and `functools.partial` binds keyword arguments before passing the callable to `BlockingPortal.call()`.
- **Implemented Correction:** Built `_ASGISyncClient` in `tests/conftest.py` wrapping `httpx.AsyncClient(transport=httpx.ASGITransport(app=app))` via `anyio.from_thread.start_blocking_portal()` and `functools.partial(...)`.
- **Regression Test & Verification Result:** All 4 API-backed test modules (`test_api_and_persistence.py`, `test_all_invariants.py`, `test_adversarial_cases.py`, `test_semantic_and_backpressure.py`) passed in the 25-test `pytest` suite.

---

## Entry 3: Uncached Per-Message `re.compile()` Bottleneck at 10k–100k Scale

- **AI Tool Used:** Antigravity Agent
- **Development Task:** Running the 100 / 1,000 / 10,000 / 100,000-call benchmark suite (`benchmarks/run_benchmarks.py`).
- **Generated Implementation:** `src/policy_engine/matchers.py` executed `[re.compile(p) for p in patterns]` on every clause check of every message, and `src/policy_engine/engine.py` called `policy_pack.enabled_policies()` inside the per-message loop.
- **Identified Mistake / Incorrect Assumption:** Assumed Python's internal `re` cache alone would make `re.compile()` negligible at 100,000 conversations (~15M pattern evaluations).
- **Evidence of the Issue:** Initial benchmark run `task-200` exceeded the 120s timeout without finishing the 10k/100k suite.
- **Technical Diagnosis:** Repeatedly invoking `re.compile()` inside tight loops plus rebuilding `enabled_policies()` per message added substantial Python call and list-allocation overhead.
- **Implemented Correction:** Added `@lru_cache(maxsize=512)` on `_compile_regex(pattern)` in `src/policy_engine/matchers.py` and hoisted `enabled_policies = policy_pack.enabled_policies()` outside the message loop in `src/policy_engine/engine.py`.
- **Regression Test & Verification Result:** Full benchmark (`task-217`) completed cleanly: 100 calls in 0.379s (263.68 cps with SQLite WAL), 1,000 calls in 3.809s (262.56 cps), 10,000 calls in 42.988s (232.62 cps), and 100,000 in-memory calls in 78.085s (1,280.66 cps), with 0 invariant violations and 1.0 critical-policy recall.

---

## Entry 4: Frontend `postcss` Package Version Typo & Ambiguous Text Query

- **AI Tool Used:** Antigravity Agent
- **Development Task:** Frontend dependency installation and Vitest testing (`frontend/package.json`, `frontend/src/test/App.test.tsx`).
- **Generated Implementation:** Specified `"postcss": "10.4.49"` (non-existent major version; PostCSS 8.x is current) and `screen.findByText("10")` in the Overview test.
- **Identified Mistake / Incorrect Assumption:** Confused `autoprefixer` (10.x) versioning with `postcss` (8.x), and assumed `"10"` appeared only once in the Overview DOM (it appeared in both the KPI card and the `completed: 10` status pill).
- **Evidence of the Issue:** `npm install` failed with `ERESOLVE unable to resolve dependency tree`, and `vitest` (`task-172`) failed with `Found multiple elements with the text: 10`.
- **Implemented Correction:** Updated `postcss` to `8.4.49` in `frontend/package.json` and changed the test assertion to `findAllByText("10")`.
- **Verification Result:** `npm install`, `tsc -b && vite build`, and `npm test` (5/5 tests) all succeeded.
