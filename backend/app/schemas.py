"""Pydantic schemas for Make India Safe API."""

from typing import List, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str
    password: str


class PhonePinSignupRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=20)
    pin: str = Field(pattern=r"^\d{4}$")
    full_name: str = Field(default="Citizen User", min_length=1, max_length=120)
    role: str = Field(default="citizen", pattern="^(citizen|national_commander|state_ops_admin|dispatcher)$")
    jurisdiction: str = "Noida"
    language: str = "en"


class PhonePinLoginRequest(BaseModel):
    phone: str = Field(min_length=10, max_length=20)
    pin: str = Field(pattern=r"^\d{4}$")


class RegisterCitizenRequest(BaseModel):
    email: str
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    jurisdiction: str = "Noida"
    language: str = "en"


class CameraCreateRequest(BaseModel):
    name: str
    city: str
    lat: float
    lon: float
    rtsp_endpoint: str
    legal_auth_ref: str
    sensor_type: str = "rgb_cctv"
    privacy_mask_zones: List[str] = Field(default_factory=list)


class SensorIngestRequest(BaseModel):
    node_id: str
    sensor_type: str
    observed_signal: str
    ai_triage_score: float = Field(ge=0.0, le=1.0)
    severity: str = "high"
    lat: float
    lon: float
    city: str
    payload_digest: Optional[str] = None


class IncidentCreateRequest(BaseModel):
    source_type: str = "camera_cv"
    source_id: Optional[str] = None
    category_code: str
    title: str
    city: str
    lat: float
    lon: float
    observed_sensor_cue: str
    ai_triage_score: float = Field(ge=0.0, le=1.0)
    severity: str = "medium"
    evidence_summary: str


class IncidentVerifyRequest(BaseModel):
    decision: str = Field(pattern="^(verify|dismiss)$")
    note: str = ""
    approve_public: bool = False


class DispatchRequest(BaseModel):
    incident_id: str
    unit_type: str
    unit_callsign: str
    notes: str = ""


class PublicToggleRequest(BaseModel):
    enabled: bool


class AdvisoryCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    body: str = Field(min_length=5, max_length=2000)
    advisory_type: str = "official_advisory"
    severity: str = "advisory"
    city: str
    lat: Optional[float] = None
    lon: Optional[float] = None
    radius_km: float = Field(default=5.0, ge=0.5, le=200.0)


class CitizenReportRequest(BaseModel):
    report_type: str = "road_hazard"
    is_sos: bool = False
    description: str = Field(min_length=3, max_length=1000)
    city: str
    lat: float
    lon: float
    evidence_note: Optional[str] = None


class CitizenSettingsUpdateRequest(BaseModel):
    language: Optional[str] = None
    location_radius_km: Optional[float] = Field(default=None, ge=1.0, le=100.0)
    alerts_enabled: Optional[bool] = None
    jurisdiction: Optional[str] = None


class TaxonomyUpdateRequest(BaseModel):
    label: Optional[str] = None
    observable_cues: Optional[str] = None
    default_severity: Optional[str] = None


class FineIssueRequest(BaseModel):
    incident_id: str
    offense_section: str = Field(min_length=2, max_length=120)
    offense_label: str = Field(min_length=3, max_length=180)
    amount_inr: int = Field(ge=100, le=500000)
    recipient_label: str = Field(min_length=2, max_length=140)
    recipient_phone: Optional[str] = None
    delivery_channel: str = "sms_and_citizen_portal"


class LegalCaseCreateRequest(BaseModel):
    incident_id: str
    legal_sections: str = Field(min_length=2, max_length=160)
    case_title: str = Field(min_length=3, max_length=180)
    police_station: str = Field(min_length=2, max_length=140)
    investigating_officer: str = Field(default="Duty Investigating Officer", min_length=2, max_length=120)
    recipient_label: str = Field(min_length=2, max_length=140)
    recipient_phone: Optional[str] = None


class FineCitizenRespondRequest(BaseModel):
    action: str = Field(pattern="^(pay|contest)$")
    note: str = ""

