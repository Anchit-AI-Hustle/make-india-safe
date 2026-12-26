"""Request bodies. Unknown fields are refused, so a client cannot slip in a value such as a role."""

from typing import Annotated, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


def _text(low: int, high: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=low, max_length=high)]


Name = _text(2, 120)
City = _text(2, 80)
CityOrBlank = _text(0, 80)
Note = _text(0, 1000)
Reason = _text(3, 1000)
Email = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
Password = Annotated[str, StringConstraints(min_length=12, max_length=200)]
Pin = Annotated[str, StringConstraints(pattern=r"^\d{6}$")]
Lat = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Lon = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Severity = Literal["low", "medium", "high", "critical"]
StaffRole = Literal["national_commander", "state_admin", "traffic_ops", "police_ops", "fire_ems", "border_customs", "civil_defense", "auditor"]
UnitType = Literal["police", "ambulance", "fire", "disaster_response", "traffic", "bomb_disposal"]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Setup(Body):
    code: str = Field(max_length=200)
    email: Email
    full_name: Name
    password: Password


class Login(Body):
    email: Email
    password: str = Field(max_length=200)
    otp: Optional[Annotated[str, StringConstraints(pattern=r"^\d{6}$")]] = None


class PhoneSignup(Body):
    phone: str = Field(min_length=10, max_length=20)
    pin: Pin
    full_name: Name
    city: CityOrBlank = ""
    language: Literal["en", "hi"] = "en"
    consent: Literal[True]


class PhoneLogin(Body):
    phone: str = Field(min_length=10, max_length=20)
    pin: Pin


class PasswordChange(Body):
    current: str = Field(max_length=200)
    new: Password


class Otp(Body):
    code: Annotated[str, StringConstraints(pattern=r"^\d{6}$")]


class PasswordOnly(Body):
    password: str = Field(max_length=200)


class StaffCreate(Body):
    email: Email
    full_name: Name
    role: StaffRole
    areas: List[City] = Field(min_length=1, max_length=50)


class StaffUpdate(Body):
    active: Optional[bool] = None
    role: Optional[StaffRole] = None
    areas: Optional[List[City]] = Field(default=None, min_length=1, max_length=50)
    reset_password: bool = False
    reset_two_step: bool = False


class DeviceCreate(Body):
    kind: Literal["camera", "xray", "thermal", "acoustic", "trace"]
    name: Name
    city: City
    lat: Lat
    lon: Lon
    legal_auth_ref: _text(4, 160)
    stream_url: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=500, pattern=r"^(rtsps?|https?)://\S+$")]] = None
    traffic_direction: Optional[Annotated[List[Annotated[float, Field(ge=-1, le=1)]], Field(min_length=2, max_length=2)]] = None


class DeviceReading(Body):
    """An alarm from a real instrument. The instrument decides that it is an alarm; this program only records it."""
    category_code: _text(2, 40)
    observed: _text(3, 500)
    score: Optional[Annotated[float, Field(ge=0, le=1)]] = None
    severity: Optional[Severity] = None
    reading_id: _text(4, 80)
    still_base64: Optional[Annotated[str, StringConstraints(max_length=6_000_000)]] = None
    is_test: bool = False


class IncidentCreate(Body):
    category_code: _text(2, 40)
    title: _text(3, 160)
    city: City
    lat: Optional[Lat] = None
    lon: Optional[Lon] = None
    observed_cue: _text(3, 1000)
    severity: Severity = "medium"
    is_test: bool = False


class Decision(Body):
    decision: Literal["verify", "dismiss"]
    note: Reason


class Publish(Body):
    public: bool
    note: _text(0, 300) = ""


class Dispatch(Body):
    incident_id: _text(4, 40)
    unit_type: UnitType
    unit_callsign: _text(2, 60)
    notes: Note = ""


class DispatchProgress(Body):
    status: Literal["acknowledged", "arrived", "closed"]


class ReasonOnly(Body):
    note: Reason


class ReportAction(Body):
    action: Literal["seen", "raise_incident", "close"]
    note: Note = ""
    category_code: Optional[_text(2, 40)] = None
    severity: Severity = "high"


class Toggle(Body):
    enabled: bool


class Advisory(Body):
    title: _text(3, 160)
    body: _text(5, 2000)
    advisory_type: Literal["official_advisory", "road_closure", "weather", "civil_defense"] = "official_advisory"
    severity: Literal["info", "advisory", "high", "critical"] = "advisory"
    city: City


class CategoryUpdate(Body):
    label: Optional[_text(3, 80)] = None
    observable_cues: Optional[_text(3, 300)] = None
    default_severity: Optional[Severity] = None


class Place(Body):
    name: Name
    place_type: Literal["hospital", "shelter", "power", "bridge", "other"]
    city: City
    lat: Lat
    lon: Lon
    status: Literal["operational", "standby", "closed"] = "operational"
    source_note: _text(3, 200)


class RoadFix(Body):
    corridor_name: Name
    city: City
    lat: Optional[Lat] = None
    lon: Optional[Lon] = None
    issue: _text(3, 300)
    intervention: _text(3, 300)
    status: Literal["proposed", "approved", "in_progress", "completed"] = "proposed"


class RoadFixStatus(Body):
    status: Literal["proposed", "approved", "in_progress", "completed"]


class NoticeCreate(Body):
    incident_id: _text(4, 40)
    official_ref: _text(4, 80)
    title: _text(3, 180)
    legal_sections: _text(2, 160)
    office: _text(2, 140)
    amount_inr: Optional[Annotated[int, Field(ge=1, le=500_000)]] = None


class NoticeStatus(Body):
    status: Literal["recorded", "paid", "cancelled", "closed"]


class Claim(Body):
    code: _text(12, 24)


class Contest(Body):
    action: Literal["contest"]
    note: Reason


class Report(Body):
    report_type: Literal["sos", "road_hazard", "waterlogging", "public_safety_tip"] = "road_hazard"
    description: _text(3, 1000)
    city: CityOrBlank = ""
    lat: Optional[Lat] = None
    lon: Optional[Lon] = None


class Settings(Body):
    language: Optional[Literal["en", "hi"]] = None
    city: Optional[CityOrBlank] = None


class DrishtiRequest(Body):
    scenario: Literal["collision_course", "fire_plume", "wrong_way", "crowd_surge", "unattended_object", "normal_benign"] = "collision_course"
    condition: Literal["daylight_clear", "low_light_night", "fog_low_contrast", "crowded_scene"] = "daylight_clear"
    city: City


class DrishtiEvent(BaseModel):
    """What a Drishti event must contain. Extra fields are ignored."""
    id: Optional[_text(1, 80)] = None
    event_type: _text(2, 80)
    observed_event: _text(1, 1000) = "No description was sent"
    confidence: Optional[Annotated[float, Field(ge=0, le=1)]] = None
    severity: Severity = "high"
    is_precursor_risk: bool = False
    is_synthetic: bool = False
    city: CityOrBlank = ""
    lat: Optional[Lat] = None
    lon: Optional[Lon] = None


class DrishtiDelivery(BaseModel):
    delivery_id: _text(1, 120)
    event_type: _text(1, 80)
    data: DrishtiEvent
