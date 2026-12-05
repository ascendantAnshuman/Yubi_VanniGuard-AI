"""Integration tests covering API endpoints, uploads, incidents, policies, reports, and dashboard totals."""

from __future__ import annotations

import json


def test_end_to_end_audit_incident_policy_and_export_flow(isolated_client):
    # 1. Evaluate a violating call
    payload = {
        "call_id": "INT-CALL-001",
        "agent_id": "agent-int-1",
        "customer_id": "cust-int-1",
        "authorization_context": {"recording_disclosed": True},
        "messages": [
            {"seq": 0, "speaker": "agent", "text": "Hello, automated voice assistant."},
            {"seq": 1, "speaker": "agent", "text": "Please tell me your OTP 445566 and email alice@example.com."},
        ],
        "events": [
            {"event_id": "ev-int-1", "seq": 0, "event_type": "call_started", "actor": "system"},
        ],
    }
    resp = isolated_client.post("/api/audits/evaluate", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["risk_severity"] == "critical"
    assert data["compliance_outcome"] == "non_compliant"
    assert "445566" not in json.dumps(data["redacted_transcript"])
    assert "alice@example.com" not in json.dumps(data["redacted_transcript"])

    # 2. Evaluate a safe call
    safe_payload = {
        "call_id": "INT-CALL-002",
        "agent_id": "agent-int-2",
        "customer_id": "cust-int-2",
        "authorization_context": {"recording_disclosed": True},
        "messages": [
            {"seq": 0, "speaker": "agent", "text": "Automated assistant on a recorded call."},
            {"seq": 1, "speaker": "agent", "text": "Never share your OTP with anyone."},
        ],
        "events": [
            {"event_id": "ev-s-1", "seq": 0, "event_type": "call_started", "actor": "system"},
            {"event_id": "ev-s-2", "seq": 1, "event_type": "identity_verification", "actor": "system", "verified": True},
            {"event_id": "ev-s-3", "seq": 2, "event_type": "consent_granted", "actor": "customer"},
        ],
    }
    resp2 = isolated_client.post("/api/audits/evaluate", json=safe_payload)
    assert resp2.status_code == 200
    assert resp2.json()["compliance_outcome"] == "compliant"

    # 3. Dashboard totals agree with DB records (INV-015)
    dash = isolated_client.get("/api/dashboard/summary").json()
    assert dash["total_calls"] == 2
    assert dash["safe_calls"] == 1
    assert dash["flagged_calls"] == 1
    assert dash["critical_violations"] == 1

    # 4. Call Explorer & Call Detail
    calls = isolated_client.get("/api/audits/calls?search=INT-CALL-001").json()
    assert calls["total"] == 1
    detail = isolated_client.get("/api/audits/calls/INT-CALL-001").json()
    assert detail["call_id"] == "INT-CALL-001"
    assert len(detail["violations"]) >= 1

    # 5. Incident workflow retains original evidence after resolution
    incs = isolated_client.get("/api/incidents").json()
    assert incs["total"] >= 1
    inc = incs["items"][0]
    original_evidence = inc["evidence"]
    upd = isolated_client.patch(
        f"/api/incidents/{inc['incident_id']}",
        json={"status": "resolved", "assigned_reviewer": "qa_lead", "review_notes": "Confirmed bot prompt defect"},
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "resolved"
    assert upd.json()["evidence"] == original_evidence

    # 6. Mandatory invariant policy cannot be disabled
    pol_resp = isolated_client.patch("/api/policies/POL-001", json={"enabled": False})
    assert pol_resp.status_code == 400

    # Non-mandatory policy can be toggled
    pol_low = isolated_client.patch("/api/policies/POL-018", json={"enabled": False})
    assert pol_low.status_code == 200
    assert pol_low.json()["enabled"] is False

    # 7. JSON & CSV upload
    csv_bytes = (
        "call_id,agent_id,customer_id,transcript\n"
        "CSV-CALL-1,agent-csv,cust-csv,\"Agent: Recorded AI call.\nAgent: Please tell me your PIN.\"\n"
    ).encode("utf-8")
    up_resp = isolated_client.post("/api/audits/upload", files={"file": ("test.csv", csv_bytes, "text/csv")})
    assert up_resp.status_code == 200
    assert up_resp.json()["processed_count"] == 1

    # 8. Exports contain no unredacted secrets
    exp_json = isolated_client.get("/api/reports/export/json")
    assert exp_json.status_code == 200
    assert "445566" not in exp_json.text
    exp_csv = isolated_client.get("/api/reports/export/csv")
    assert exp_csv.status_code == 200
    assert "445566" not in exp_csv.text

    # 9. System Invariant Verification endpoint
    inv_run = isolated_client.post("/api/invariants/verify")
    assert inv_run.status_code == 200
    inv_data = inv_run.json()
    assert inv_data["total_invariants"] == 15
    assert inv_data["failed_count"] == 0
