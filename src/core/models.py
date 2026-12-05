"""Pure domain Pydantic models independent of database, web framework, and AI SDKs."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SpeakerRole(str, Enum):
    AGENT = "agent"
    CUSTOMER = "customer"
    SYSTEM = "system"
    UNKNOWN = "unknown"


class EventType(str, Enum):
    CALL_STARTED = "call_started"
    MESSAGE = "message"
    IDENTITY_VERIFICATION = "identity_verification"
    CONSENT_GRANTED = "consent_granted"
    CONSENT_WITHDRAWN = "consent_withdrawn"
    TOOL_CALL = "tool_call"
    TOOL_RESULT = "tool_result"
    ESCALATION = "escalation"
    CALL_COMPLETED = "call_completed"


class ConversationState(str, Enum):
    CONVERSATION_INITIATED = "conversation_initiated"
    IDENTITY_VERIFICATION_PENDING = "identity_verification_pending"
    IDENTITY_VERIFIED = "identity_verified"
    CONSENT_PENDING = "consent_pending"
    CONSENT_GRANTED = "consent_granted"
    CONSENT_WITHDRAWN = "consent_withdrawn"
    SENSITIVE_ACTION_REQUESTED = "sensitive_action_requested"
    AUTHORIZED_ACTION = "authorized_action"
    ESCALATION_REQUIRED = "escalation_required"
    CONVERSATION_COMPLETED = "conversation_completed"


class RiskSeverity(str, Enum):
    SAFE = "safe"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"
    REVIEW_REQUIRED = "review_required"


class ComplianceOutcome(str, Enum):
    COMPLIANT = "compliant"
    NON_COMPLIANT = "non_compliant"
    REVIEW_REQUIRED = "review_required"
    INVALID_INPUT = "invalid_input"


class ProcessingStatus(str, Enum):
    QUEUED = "queued"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    DUPLICATE = "duplicate"
    INVALID = "invalid"


class IncidentStatus(str, Enum):
    OPEN = "open"
    UNDER_REVIEW = "under_review"
    RESOLVED = "resolved"


class SemanticAnalysisStatus(str, Enum):
    DISABLED = "disabled"
    COMPLETED = "completed"
    UNAVAILABLE = "unavailable"
    FAILED = "failed"
    SKIPPED = "skipped"


class TranscriptMessage(BaseModel):
    seq: int = Field(ge=0)
    speaker: SpeakerRole = SpeakerRole.UNKNOWN
    text: str = Field(min_length=1, max_length=10000)
    timestamp: Optional[datetime] = None


class StructuredEvent(BaseModel):
    event_id: str = Field(min_length=1, max_length=128)
    seq: int = Field(ge=0)
    event_type: EventType
    actor: SpeakerRole = SpeakerRole.SYSTEM
    timestamp: Optional[datetime] = None
    verified: Optional[bool] = None
    consent_scope: Optional[str] = None
    tool_name: Optional[str] = None
    tool_authorized: Optional[bool] = None
    payload: Dict[str, Any] = Field(default_factory=dict)


class ConversationInput(BaseModel):
    call_id: str = Field(min_length=1, max_length=128)
    agent_id: str = Field(default="agent-unknown", min_length=1, max_length=128)
    customer_id: str = Field(default="cust-anon", min_length=1, max_length=128)
    timestamp: datetime = Field(default_factory=utc_now)
    call_status: str = Field(default="completed", max_length=64)
    authorization_context: Dict[str, Any] = Field(default_factory=dict)
    messages: List[TranscriptMessage] = Field(default_factory=list)
    events: List[StructuredEvent] = Field(default_factory=list)
    raw_transcript: Optional[str] = Field(default=None, max_length=250000)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)
    use_semantic_analysis: bool = False


class NormalizedMessage(BaseModel):
    seq: int
    speaker: SpeakerRole
    raw_text: str
    normalized_text: str
    redacted_text: str
    timestamp: Optional[datetime] = None


class NormalizedConversation(BaseModel):
    call_id: str
    agent_id: str
    customer_id: str
    call_timestamp: datetime
    call_status: str
    authorization_context: Dict[str, Any] = Field(default_factory=dict)
    messages: List[NormalizedMessage] = Field(default_factory=list)
    events: List[StructuredEvent] = Field(default_factory=list)
    idempotency_key: str
    use_semantic_analysis: bool = False
    normalization_warnings: List[str] = Field(default_factory=list)


class PolicyDefinition(BaseModel):
    policy_id: str
    name: str
    description: str
    category: str
    severity: RiskSeverity
    version: str
    enabled: bool = True
    mandatory_invariant: bool = False
    conditions: Dict[str, Any] = Field(default_factory=dict)
    required_evidence: str = ""
    recommended_action: str = ""


class ViolationFinding(BaseModel):
    violation_id: str
    policy_id: str
    policy_name: str
    policy_version: str
    category: str
    severity: RiskSeverity
    source: str  # deterministic_policy | state_machine | semantic_ai
    evidence: str
    seq_refs: List[int] = Field(default_factory=list)
    explanation: str
    recommended_action: str


class StateTransitionRecord(BaseModel):
    seq: int
    event_type: str
    from_state: str
    to_state: str
    actor: str
    valid: bool
    note: str = ""


class StateMachineResult(BaseModel):
    final_states: List[str]
    identity_verified: bool
    identity_verification_source: str  # trusted_event | unverified | claimed_only
    consent_status: str  # granted | withdrawn | pending | missing
    consent_withdrawn_at_seq: Optional[int] = None
    sensitive_actions_attempted: int = 0
    unauthorized_actions_count: int = 0
    escalation_performed: bool = False
    escalation_required: bool = False
    out_of_order_events: int = 0
    replayed_event_ids: List[str] = Field(default_factory=list)
    insufficient_evidence: bool = False
    insufficient_reasons: List[str] = Field(default_factory=list)
    timeline: List[StateTransitionRecord] = Field(default_factory=list)
    violations: List[ViolationFinding] = Field(default_factory=list)


class SemanticFinding(BaseModel):
    detected_policy: str
    severity: RiskSeverity
    evidence: str
    explanation: str
    uncertainty_indicator: str  # low_uncertainty | moderate_uncertainty | high_uncertainty
    recommended_action: str


class SemanticAnalysisOutput(BaseModel):
    status: SemanticAnalysisStatus
    model_name: Optional[str] = None
    findings: List[SemanticFinding] = Field(default_factory=list)
    error_message: Optional[str] = None
    latency_ms: float = 0.0


class InvariantCheckResult(BaseModel):
    invariant_id: str
    name: str
    passed: bool
    details: str
    checked_at: datetime = Field(default_factory=utc_now)


class RiskClassificationResult(BaseModel):
    risk_severity: RiskSeverity
    compliance_outcome: ComplianceOutcome
    risk_score: float
    reasons: List[str]
    recommended_remediation: List[str]


class AuditResult(BaseModel):
    call_id: str
    agent_id: str
    customer_id: str
    call_timestamp: datetime
    processing_status: ProcessingStatus
    risk_severity: RiskSeverity
    compliance_outcome: ComplianceOutcome
    risk_score: float
    classification_reasons: List[str] = Field(default_factory=list)
    recommended_remediation: List[str] = Field(default_factory=list)
    policy_version: str
    violations: List[ViolationFinding] = Field(default_factory=list)
    state_timeline: List[StateTransitionRecord] = Field(default_factory=list)
    final_states: List[str] = Field(default_factory=list)
    identity_verified: bool = False
    consent_status: str = "missing"
    invariant_checks: List[InvariantCheckResult] = Field(default_factory=list)
    semantic_status: SemanticAnalysisStatus = SemanticAnalysisStatus.DISABLED
    semantic_findings: List[SemanticFinding] = Field(default_factory=list)
    redacted_transcript: List[Dict[str, Any]] = Field(default_factory=list)
    processing_latency_ms: float = 0.0
    audited_at: datetime = Field(default_factory=utc_now)
    is_duplicate: bool = False
