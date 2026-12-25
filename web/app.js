/* Make India Safe - Desktop Web & Mobile PWA Client */

const API_BASE = window.MIS_API_BASE || (window.location.hostname.includes("pages.dev") || window.location.hostname === "make-india-safe.anchit-tandon.com"
  ? "https://api-make-india-safe.anchit-tandon.com"
  : "");

const state = {
  portal: "admin",
  tab: "overview",
  region: "all",
  token: localStorage.getItem("mis_token") || "",
  user: JSON.parse(localStorage.getItem("mis_user") || "null"),
  authMode: "login",
  pendingSignup: null,
  showAuthPanel: false,
  apiOnline: null,
  showPrivacyMask: true,
  mapLayers: { cameras: true, greyspots: true, bays: true, benchmarks: true, corridors: true, incidents: true, sensors: true, shelters: true },
  mapInstance: null,
};
window.state = state;

const CITIZEN_TABS = [
  { id: "home", label: "Safety Feed", icon: "SF" },
  { id: "notices", label: "My Notices & Cases", icon: "NC" },
  { id: "map", label: "Safe Map", icon: "MP" },
  { id: "sos", label: "SOS & Report", icon: "SO" },
  { id: "alerts", label: "Alerts & Guides", icon: "GD" },
  { id: "settings", label: "Sign In & Prefs", icon: "ST" },
];

const ADMIN_TABS = [
  { id: "overview", label: "Command Room", icon: "CR" },
  { id: "crime-ops", label: "Crime & Action Hub", icon: "CA" },
  { id: "map", label: "God's Eye Map", icon: "GM" },
  { id: "cameras", label: "CCTV Video Wall", icon: "CV" },
  { id: "incidents", label: "Verification Desk", icon: "VD" },
  { id: "crash-studio", label: "Crash Studio", icon: "CS" },
  { id: "sensors", label: "X-Ray & Thermal", icon: "XR" },
  { id: "public-controls", label: "Public Controls", icon: "PC" },
  { id: "dispatch", label: "Responder Fleet", icon: "RF" },
  { id: "road-safety", label: "Road Safety", icon: "RS" },
  { id: "taxonomy", label: "Cue Taxonomy", icon: "TX" },
  { id: "civil-defense", label: "Civil Defense", icon: "CD" },
  { id: "evidence", label: "BSA Evidence & Audit", icon: "EV" },
  { id: "drishti", label: "Drishti AI Engine", icon: "DR" },
  { id: "analytics", label: "Analytics & Reports", icon: "AN" },
];

const REGIONS = {
  all: { label: "All India (National)", center: [22.5937, 78.9629], zoom: 5, cities: [] },
  world: { label: "World View (Max Zoom-Out)", center: [20.0, 40.0], zoom: 2, cities: [] },
  ncr: { label: "Delhi-NCR / Noida", center: [28.58, 77.33], zoom: 13, cities: ["noida", "delhi", "gurugram", "ghaziabad", "ncr"] },
  maharashtra: { label: "Maharashtra (Samruddhi / Nagpur)", center: [20.55, 76.6], zoom: 8, cities: ["nagpur", "mumbai", "pune", "samruddhi", "nashik", "maharashtra"] },
  punjab: { label: "Punjab (Attari ICP Border)", center: [31.604, 74.573], zoom: 13, cities: ["attari", "amritsar", "punjab"] },
  karnataka: { label: "Karnataka (Bengaluru)", center: [12.9716, 77.5946], zoom: 13, cities: ["bengaluru", "bangalore", "karnataka"] },
  tamilnadu: { label: "Tamil Nadu (Chennai)", center: [13.0827, 80.2707], zoom: 13, cities: ["chennai", "tamil nadu"] },
};

const INDIA_HELPLINES = [
  { number: "112", label: "National Emergency" },
  { number: "100", label: "Police" },
  { number: "101", label: "Fire & Rescue" },
  { number: "102", label: "Ambulance" },
  { number: "108", label: "Disaster / Trauma" },
  { number: "1098", label: "Childline India" },
  { number: "1930", label: "Cyber Crime" },
];

function defaultDemoState() {
  return {
    advisories: [
      { id: "adv_01", city: "Noida / Delhi-NCR", title: "NH-24 Dense Fog & Speed Advisory", body: "Maintain 50 km/h max speed between Sector 62 and Ghazipur. Emergency highway patrol active.", severity: "advisory", created_at: "2026-12-24 06:15 IST" },
      { id: "adv_02", city: "Maharashtra", title: "Samruddhi Mahamarg Fatigue Rest Advisory", body: "Take a 15-minute break every 2 hours. Trauma ambulances positioned at Km 142 and Km 288.", severity: "normal", created_at: "2026-12-24 05:40 IST" },
    ],
    cameras: [
      { id: "cam_ncr_01", name: "DND Flyway Toll Plaza Gantry 04", city: "Noida", lat: 28.5701, lon: 77.3112, legal_auth_ref: "UP-ICCC-2026-041", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
      { id: "cam_ncr_02", name: "Noida Sector 18 Metro Arterial", city: "Noida", lat: 28.5708, lon: 77.3261, legal_auth_ref: "UP-ICCC-2026-042", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
      { id: "cam_mh_01", name: "Samruddhi Expressway Km 142 Overpass", city: "Nagpur", lat: 21.0842, lon: 78.9921, legal_auth_ref: "NHAI-MH-2026-119", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
      { id: "cam_pb_01", name: "Attari ICP Freight Gate North", city: "Attari", lat: 31.6048, lon: 74.5732, legal_auth_ref: "LPAI-PB-2026-008", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/DICOS" },
      { id: "cam_ka_01", name: "Silk Board Flyover Arterial Cam 02", city: "Bengaluru", lat: 12.9177, lon: 77.6238, legal_auth_ref: "BTP-BLR-2026-205", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
    ],
    sensors: [
      { id: "sen_01", name: "Attari ICP Cargo X-Ray Portal (DICOS)", sensor_type: "xray_dicos", city: "Attari", lat: 31.6042, lon: 74.5729, status: "awaiting_authorized_credentials", required_env_vars: ["DICOS_PORTAL_HOST", "DICOS_MTLS_CERT_PATH"] },
      { id: "sen_02", name: "DND Perimeter LWIR Thermal Array", sensor_type: "lwir_thermal", city: "Noida", lat: 28.5695, lon: 77.3095, status: "awaiting_authorized_credentials", required_env_vars: ["LWIR_RTSP_URI", "LWIR_API_TOKEN"] },
      { id: "sen_03", name: "Metro Hub Explosive Trace Detector (ETD)", sensor_type: "etd_trace", city: "Delhi", lat: 28.6328, lon: 77.2197, status: "awaiting_authorized_credentials", required_env_vars: ["ETD_BROKER_URL", "ETD_CLIENT_CERT"] },
      { id: "sen_04", name: "NDMA SACHET CAP v1.2 Alert Feed", sensor_type: "ndma_cap", city: "All India", lat: 28.6139, lon: 77.2090, status: "awaiting_authorized_credentials", required_env_vars: ["NDMA_CAP_FEED_URL", "IMD_WHITELIST_IP"] },
    ],
    incidents: [
      { id: "inc_demo_01", title: "Multi-Vehicle Lane Blockage (Synthetic Demo)", city: "Noida", lat: 28.5735, lon: 77.3210, category_code: "ROAD_CRASH", observed_sensor_cue: "Stationary vehicle cluster + hazard flashers on Expressway Lane 2", ai_triage_score: 0.91, verification_status: "pending_human_verification", public_approved: false, severity: "high", evidence_sha256: "7f4e9b2c1a8d045e3b19a2f604e81d77c9012b45a1e6c22f9a3d018c65e4120b" },
      { id: "inc_demo_02", title: "Severe Underpass Waterlogging (Verified Demo)", city: "Bengaluru", lat: 12.9212, lon: 77.6215, category_code: "FLOOD_HAZARD", observed_sensor_cue: "Drainage gauge > 45cm + duty officer visual verification", ai_triage_score: 0.86, verification_status: "verified", public_approved: true, severity: "medium", evidence_sha256: "3c11d8a095f44b2e8e71a9c3f1120987ab54c2e198d4a0128f7e6c5b4a3d2e10" },
    ],
    controls: [
      { layer_key: "public_advisories", label: "Government Public Advisories", description: "Official NDMA/State civic alerts shown in Citizen Feed.", enabled: true, locked_private: false },
      { layer_key: "verified_road_hazards", label: "Verified Road Hazards & Diversions", description: "Human-verified crashes and waterlogging pins on Citizen Map.", enabled: true, locked_private: false },
      { layer_key: "shelters_hospitals", label: "Hospitals & Civil-Defense Shelters", description: "Public emergency shelters and trauma centers.", enabled: true, locked_private: false },
      { layer_key: "raw_cctv_streams", label: "Raw CCTV & RTSP Video Streams", description: "Hard-locked to Government Command Centre only.", enabled: false, locked_private: true },
      { layer_key: "tactical_ops_layer", label: "Responder Tactical Positions & Fleet", description: "Hard-locked private for operational security.", enabled: false, locked_private: true },
      { layer_key: "unverified_sensor_cues", label: "Unverified AI / X-Ray / Thermal Cues", description: "Hard-locked until human officer verification.", enabled: false, locked_private: true },
    ],
    road_fixes: [
      { corridor_name: "Noida-Greater Noida Expressway Km 8", status: "in_progress", intervention: "High-friction anti-skid surfacing + rumble strips before exit ramp" },
      { corridor_name: "Samruddhi Mahamarg Km 140-165", status: "planned", intervention: "Solar chevron delineators + audio-tactile shoulder markings" },
      { corridor_name: "Bengaluru Silk Board Approach", status: "completed", intervention: "Stormwater silt trap expansion + real-time underpass depth signage" },
    ],
    taxonomy: [
      { code: "ROAD_CRASH", label: "Road Crash / Vehicle Immobilization", observable_cues: "Sudden deceleration, stationary obstruction in live lane, debris field", default_severity: "high" },
      { code: "FIRE_SMOKE", label: "Fire / Thermal Plume", observable_cues: "Rising smoke column, LWIR thermal spike > 120 C", default_severity: "critical" },
      { code: "FLOOD_HAZARD", label: "Urban Waterlogging / Flash Flood", observable_cues: "Submerged carriageway markers, rising gauge level", default_severity: "medium" },
      { code: "CHECKPOINT_ANOMALY", label: "Checkpoint X-Ray / ETD Alert", observable_cues: "High-density shielded void in cargo scan or ETD positive swab", default_severity: "critical" },
      { code: "CROWD_SURGE", label: "Crowd Density Crush Risk", observable_cues: "Sustained density > 4 persons/sqm at bottleneck exit", default_severity: "high" },
    ],
    civil_assets: [
      { name: "District Combined Hospital Sector 39", asset_type: "trauma_hospital", city: "Noida", lat: 28.5672, lon: 77.3514, status: "operational" },
      { name: "NDRF 8th Battalion Depot (Ghaziabad)", asset_type: "ndrf_depot", city: "Noida", lat: 28.6692, lon: 77.4538, status: "standby" },
      { name: "Indira Gandhi Indoor Relief Shelter", asset_type: "civil_shelter", city: "Delhi", lat: 28.6331, lon: 77.2485, status: "ready" },
      { name: "Victoria Trauma Centre", asset_type: "trauma_hospital", city: "Bengaluru", lat: 12.9634, lon: 77.5737, status: "operational" },
    ],
    dispatches: [
      { id: "dsp_01", incident_id: "inc_demo_02", unit_callsign: "BLR-TRAFFIC-14", unit_type: "traffic_police", status: "on_scene", updated_at: "2026-12-24 06:20 IST" },
    ],
    evidence: [
      { id: "ev_01", incident_id: "inc_demo_02", sha256_hash: "3c11d8a095f44b2e8e71a9c3f1120987ab54c2e198d4a0128f7e6c5b4a3d2e10", bsa_sec63_status: "Part A + Part B Ready", created_at: "2026-12-24 06:18 IST" },
    ],
    audit_logs: [
      { action: "INCIDENT_VERIFIED_PUBLIC", actor_role: "national_commander", detail: "Verified inc_demo_02 and published to Citizen Map", entry_hash: "a91c8f02b47e11d39f4012aa8e7c210b" },
      { action: "PUBLIC_LAYER_LOCK_CHECK", actor_role: "system_guard", detail: "Confirmed raw_cctv_streams and tactical_ops_layer remain hard-locked private", entry_hash: "5b72e19c883a440f91d204ee11229a0c" },
    ],
    open_sos: 0,
  };
}

function getDemoState() {
  try {
    const raw = localStorage.getItem("mis_local_demo_state");
    if (raw) return JSON.parse(raw);
  } catch {}
  const d = defaultDemoState();
  localStorage.setItem("mis_local_demo_state", JSON.stringify(d));
  return d;
}

function saveDemoState(d) {
  localStorage.setItem("mis_local_demo_state", JSON.stringify(d));
}

function updateClock() {
  const el = document.getElementById("ist-clock");
  if (!el) return;
  try {
    const t = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false });
    el.textContent = `${t} IST`;
  } catch {
    el.textContent = new Date().toTimeString().slice(0, 8);
  }
}
setInterval(updateClock, 1000);

function updateConnPill(isLive) {
  state.apiOnline = isLive;
  const pill = document.getElementById("conn-pill");
  if (!pill) return;
  if (isLive) {
    pill.textContent = "Live FastAPI Connected";
    pill.className = "conn-pill live";
  } else {
    pill.textContent = "Local Interactive Preview (Demo Data)";
    pill.className = "conn-pill local";
  }
}

async function checkApiHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, { method: "GET" });
    updateConnPill(res.ok);
  } catch {
    updateConnPill(false);
  }
}

async function apiFetch(path, opts = {}) {
  const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  const res = await fetch(`${API_BASE}${path}`, Object.assign({}, opts, { headers }));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  updateConnPill(true);
  return data;
}

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isLocalMode() {
  return state.apiOnline === false || (state.user && state.user.local_only);
}

function openAuthView() {
  state.showAuthPanel = !state.showAuthPanel;
  render();
}

function enterDemoCommandRoom() {
  state.token = "local_demo_commander";
  state.user = { id: "demo_cmd", phone: "9999000001", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  localStorage.setItem("mis_token", state.token);
  localStorage.setItem("mis_user", JSON.stringify(state.user));
  render();
}

function switchPortal(portal) {
  state.portal = portal;
  state.tab = portal === "citizen" ? "home" : "overview";
  document.body.className = portal === "admin" ? "theme-admin" : "theme-citizen";
  const tag = document.getElementById("portal-tag");
  const sub = document.getElementById("brand-sub");
  if (tag) tag.textContent = portal === "admin" ? "NATIONAL COMMAND" : "CITIZEN PWA";
  if (sub) {
    sub.textContent = portal === "admin"
      ? "Situational Awareness, Tactical HD Mapping & Verified Incident Ops"
      : "Civic Alerts, Safe-Route Map & One-Tap Emergency SOS";
  }
  document.getElementById("btn-mode-citizen").classList.toggle("active", portal === "citizen");
  document.getElementById("btn-mode-admin").classList.toggle("active", portal === "admin");
  render();
}

function switchTab(tabId) {
  state.tab = tabId;
  render();
}

function renderNav() {
  const tabs = state.portal === "citizen" ? CITIZEN_TABS : ADMIN_TABS;
  document.getElementById("sidebar").innerHTML = tabs
    .map((t) => `<button class="rail-item ${state.tab === t.id ? "active" : ""}" onclick="switchTab('${t.id}')"><code style="font-size:10px;padding:2px 5px;">${t.icon}</code><span>${escapeHtml(t.label)}</span></button>`)
    .join("");
  document.getElementById("mobile-nav").innerHTML = tabs
    .slice(0, 5)
    .map((t) => `<button class="${state.tab === t.id ? "active" : ""}" onclick="switchTab('${t.id}')">${escapeHtml(t.label.split(" ")[0])}</button>`)
    .join("");
}

function stopCctvWallLoop() {
  if (state.cctvRaf) {
    cancelAnimationFrame(state.cctvRaf);
    state.cctvRaf = null;
  }
  if (state.cctvHlsInstances && state.cctvHlsInstances.length) {
    state.cctvHlsInstances.forEach((h) => { try { h.destroy(); } catch {} });
    state.cctvHlsInstances = [];
  }
  if (state.cctvWebcamStream) {
    state.cctvWebcamStream.getTracks().forEach((t) => t.stop());
    state.cctvWebcamStream = null;
    state.cctvWebcamCamId = null;
  }
}

function destroyMap() {
  stopCctvWallLoop();
  if (window.CrimeHub) window.CrimeHub.stopCrimeLoop();
  if (window.RLModules) window.RLModules.destroyCharts();
  if (state.mapInstance) {
    state.mapInstance.remove();
    state.mapInstance = null;
  }
}

function matchesRegion(cityOrName) {
  if (!state.region || state.region === "all" || state.region === "world") return true;
  const r = REGIONS[state.region];
  if (!r || !r.cities.length) return true;
  const hay = String(cityOrName || "").toLowerCase();
  return r.cities.some((c) => hay.includes(c));
}

function setRegion(regionKey) {
  state.region = regionKey;
  render();
}

function toggleMapLayer(key) {
  state.mapLayers[key] = !state.mapLayers[key];
  render();
}

const INDIA_SHORTHAND_MAP = [
  [/\bgk\s*-?\s*2\b|\bgk\s*ii\b/gi, "Greater Kailash Part 2, New Delhi"],
  [/\bgk\s*-?\s*1\b|\bgk\s*i\b/gi, "Greater Kailash Part 1, New Delhi"],
  [/\bcr\s*park\b/gi, "Chittaranjan Park, New Delhi"],
  [/\bcp\b/gi, "Connaught Place, New Delhi"],
  [/\bbkc\b/gi, "Bandra Kurla Complex, Mumbai"],
  [/\bhsr\b/gi, "HSR Layout, Bengaluru"],
  [/\bdlf\s*cyber\s*city\b/gi, "DLF Cyber City, Gurugram"],
  [/\bndls\b/gi, "New Delhi Railway Station, New Delhi"],
  [/\bigi\b/gi, "Indira Gandhi International Airport, New Delhi"],
  [/\bsec(?:tor)?\.?\s*(\d+[a-z]?)\b/gi, "Sector $1"],
];

const LOCAL_INDIA_PLACES = [
  { keys: ["gk2", "gk-2", "gk 2", "gk ii", "greater kailash 2", "greater kailash ii", "greater kailash part 2"], name: "Greater Kailash Part 2 (GK2), New Delhi, India", lat: 28.5343, lon: 77.2435, zoom: 18 },
  { keys: ["gk1", "gk-1", "gk 1", "gk i", "greater kailash 1", "greater kailash i", "greater kailash part 1"], name: "Greater Kailash Part 1 (GK1), New Delhi, India", lat: 28.5504, lon: 77.2345, zoom: 18 },
  { keys: ["connaught place", "cp new delhi", "cp delhi"], name: "Connaught Place (CP), New Delhi, India", lat: 28.6315, lon: 77.2167, zoom: 18 },
  { keys: ["cr park", "chittaranjan park"], name: "Chittaranjan Park, New Delhi, India", lat: 28.5396, lon: 77.2493, zoom: 18 },
  { keys: ["sector 18 noida", "sec 18 noida", "noida sector 18"], name: "Sector 18, Noida, Uttar Pradesh, India", lat: 28.5708, lon: 77.3261, zoom: 19 },
  { keys: ["sector 50 noida", "sec 50 noida", "noida sector 50"], name: "Sector 50, Noida, Uttar Pradesh, India", lat: 28.5721, lon: 77.3622, zoom: 18 },
  { keys: ["sector 62 noida", "sec 62 noida", "noida sector 62"], name: "Sector 62, Noida, Uttar Pradesh, India", lat: 28.6279, lon: 77.3649, zoom: 18 },
  { keys: ["saket", "select citywalk"], name: "Saket, New Delhi, India", lat: 28.5245, lon: 77.2066, zoom: 18 },
  { keys: ["hauz khas"], name: "Hauz Khas, New Delhi, India", lat: 28.5494, lon: 77.2001, zoom: 18 },
  { keys: ["india gate"], name: "India Gate, New Delhi, India", lat: 28.6129, lon: 77.2295, zoom: 18 },
  { keys: ["dlf cyber city", "cyber hub", "cyberhub"], name: "DLF Cyber City, Gurugram, Haryana, India", lat: 28.4949, lon: 77.0895, zoom: 18 },
  { keys: ["bkc", "bandra kurla"], name: "Bandra Kurla Complex (BKC), Mumbai, Maharashtra, India", lat: 19.0653, lon: 72.8687, zoom: 18 },
  { keys: ["hsr layout", "hsr"], name: "HSR Layout, Bengaluru, Karnataka, India", lat: 12.9121, lon: 77.6446, zoom: 18 },
  { keys: ["koramangala"], name: "Koramangala, Bengaluru, Karnataka, India", lat: 12.9352, lon: 77.6245, zoom: 18 },
  { keys: ["marina beach"], name: "Marina Beach, Chennai, Tamil Nadu, India", lat: 13.0500, lon: 80.2824, zoom: 18 },
  { keys: ["attari", "wagah"], name: "Attari ICP Border, Amritsar, Punjab, India", lat: 31.6048, lon: 74.5732, zoom: 18 },
];

function expandIndianLocalityQuery(raw) {
  let q = String(raw || "").trim().replace(/\s+/g, " ");
  INDIA_SHORTHAND_MAP.forEach(([re, rep]) => { q = q.replace(re, rep); });
  return q.replace(/(New Delhi)(?:,\s*New Delhi)+/gi, "New Delhi").replace(/New Delhi\s+New Delhi/gi, "New Delhi").trim();
}

function matchLocalIndiaPlace(raw) {
  const low = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!low) return null;
  for (let i = 0; i < LOCAL_INDIA_PLACES.length; i++) {
    const p = LOCAL_INDIA_PLACES[i];
    if (p.keys.some((k) => low === k || low.includes(k))) return p;
  }
  return null;
}

function updateMapZoomBadge() {
  const badge = document.getElementById("map-zoom-badge");
  if (!badge || !state.mapInstance) return;
  const z = Math.round(state.mapInstance.getZoom() * 10) / 10;
  badge.textContent = `Zoom ${z} / 22`;
}

function setMapZoom(targetZoom) {
  if (!state.mapInstance) return;
  const z = Math.max(2, Math.min(22, Number(targetZoom)));
  if (z <= 3) { state.mapInstance.flyTo([20.0, 40.0], z, { duration: 0.9 }); return; }
  if (z === 5) { state.mapInstance.flyTo([22.5937, 78.9629], 5, { duration: 0.9 }); return; }
  if (z >= 18 && state.mapInstance.getZoom() < 11) {
    const r = REGIONS[state.region] || REGIONS.ncr;
    const target = (state.region && state.region !== "all" && state.region !== "world") ? r.center : [28.5708, 77.3261];
    state.mapInstance.flyTo(target, z, { duration: 1.0 });
    return;
  }
  state.mapInstance.setZoom(z);
}

function zoomToStreet(lat, lon, zoomLevel) {
  if (!state.mapInstance) return;
  state.mapInstance.flyTo([Number(lat), Number(lon)], Number(zoomLevel || 19), { duration: 0.95 });
}

function openCameraLiveView(camId) {
  state.focusCamId = camId;
  state.tab = "cameras";
  render();
}

function jumpMapToCamera(lat, lon) {
  state.pendingMapFocus = { lat: Number(lat), lon: Number(lon), zoom: 19 };
  state.tab = "map";
  render();
}

async function searchMapLocation(ev) {
  if (ev) ev.preventDefault();
  const inp = document.getElementById("map-search-q");
  const st = document.getElementById("map-search-status");
  if (!inp || !state.mapInstance) return;
  const q = inp.value.trim();
  if (!q) return;
  const expanded = expandIndianLocalityQuery(q);
  if (st) st.textContent = "Searching location...";
  try {
    let lat, lon, displayName, targetZoom = 19, sourceLabel = "OSM India";
    const localFirst = matchLocalIndiaPlace(q);
    if (localFirst && q.length <= 14) {
      lat = localFirst.lat; lon = localFirst.lon; displayName = localFirst.name; targetZoom = localFirst.zoom || 18; sourceLabel = "India Locality Index";
    } else {
      const qEnc = encodeURIComponent(expanded) + "&countrycodes=in";
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${qEnc}`);
      const rows = await res.json();
      if (rows && rows.length) {
        lat = Number(rows[0].lat);
        lon = Number(rows[0].lon);
        displayName = rows[0].display_name;
      } else {
        const fb = matchLocalIndiaPlace(q) || matchLocalIndiaPlace(expanded);
        if (fb) {
          lat = fb.lat; lon = fb.lon; displayName = fb.name; targetZoom = fb.zoom || 18; sourceLabel = "India Locality Index";
        } else {
          const resG = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
          const rowsG = await resG.json();
          if (rowsG && rowsG.length) {
            lat = Number(rowsG[0].lat);
            lon = Number(rowsG[0].lon);
            displayName = rowsG[0].display_name;
            sourceLabel = "OSM Global";
          } else {
            if (st) st.textContent = "Location not found (try adding city or country)";
            return;
          }
        }
      }
    }
    if (state.searchMarker) {
      state.mapInstance.removeLayer(state.searchMarker);
      state.searchMarker = null;
    }
    state.mapInstance.flyTo([lat, lon], targetZoom, { duration: 1.0 });
    const sv = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`;
    state.searchMarker = L.marker([lat, lon]).addTo(state.mapInstance)
      .bindPopup(
        `<strong>${escapeHtml(displayName)}</strong>` +
        `<div style="font-size:11px;color:#64748b;margin-top:2px;">Matched via ${escapeHtml(sourceLabel)} (${lat.toFixed(5)}, ${lon.toFixed(5)})</div>` +
        `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;">` +
        `<button class="btn btn-primary btn-sm" onclick="openEmbeddedStreetView(${lat},${lon},'${escapeHtml(displayName.split(',')[0].replace(/'/g, ''))}')">Real Street View 360</button>` +
        `<button class="btn btn-sm" onclick="zoomToStreet(${lat},${lon},21)">House Max (z21)</button>` +
        `<button class="btn btn-sm" onclick="zoomToStreet(${lat},${lon},19)">Street (z19)</button>` +
        `<a class="btn btn-sm" href="${sv}" target="_blank" rel="noopener" style="text-decoration:none;">Open Full 360</a></div>`
      )
      .openPopup();
    openEmbeddedStreetView(lat, lon, displayName.split(",")[0]);
    if (st) st.textContent = `Zoomed to ${sourceLabel} (z${targetZoom}) + Real Street View`;
  } catch {
    const fb = matchLocalIndiaPlace(q) || matchLocalIndiaPlace(expanded);
    if (fb) {
      if (state.searchMarker) { state.mapInstance.removeLayer(state.searchMarker); state.searchMarker = null; }
      state.mapInstance.flyTo([fb.lat, fb.lon], fb.zoom || 18, { duration: 1.0 });
      state.searchMarker = L.marker([fb.lat, fb.lon]).addTo(state.mapInstance).bindPopup(`<strong>${escapeHtml(fb.name)}</strong>`).openPopup();
      if (st) st.textContent = `Zoomed to India Locality Index (z${fb.zoom || 18})`;
    } else if (st) {
      st.textContent = "Search offline";
    }
  }
}

function tacticalPillBarHtml(showLayerToggles) {
  return `
    <div class="pill-bar">
      <div class="layer-pills">
        ${showLayerToggles ? `
          <button class="layer-pill ${state.mapLayers.cameras ? "active" : ""}" onclick="toggleMapLayer('cameras')"><span class="dot" style="background:#38bdf8;"></span>AI Cameras + FoV</button>
          <button class="layer-pill ${state.mapLayers.greyspots ? "active" : ""}" onclick="toggleMapLayer('greyspots')"><span class="dot" style="background:#f59e0b;"></span>Near-Miss Greyspots</button>
          <button class="layer-pill ${state.mapLayers.bays ? "active" : ""}" onclick="toggleMapLayer('bays')"><span class="dot" style="background:#f43f5e;"></span>Targeted Screening Bays</button>
          <button class="layer-pill ${state.mapLayers.benchmarks ? "active" : ""}" onclick="toggleMapLayer('benchmarks')"><span class="dot" style="background:#10b981;"></span>Verified Benchmarks</button>
          <button class="layer-pill ${state.mapLayers.corridors ? "active" : ""}" onclick="toggleMapLayer('corridors')"><span class="dot" style="background:#60a5fa;"></span>Corridor Routes</button>
          <button class="layer-pill ${state.mapLayers.incidents ? "active" : ""}" onclick="toggleMapLayer('incidents')"><span class="dot" style="background:#e11d48;"></span>Incidents</button>
          <button class="layer-pill ${state.mapLayers.sensors ? "active" : ""}" onclick="toggleMapLayer('sensors')"><span class="dot" style="background:#f59e0b;"></span>X-Ray / LWIR Checkpoints</button>
          <button class="layer-pill ${state.mapLayers.shelters ? "active" : ""}" onclick="toggleMapLayer('shelters')"><span class="dot" style="background:#10b981;"></span>Shelters &amp; Trauma</button>
        ` : `<strong style="font-size:12.5px;">Regional Live Feed &amp; Map Scope:</strong>`}
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <form onsubmit="searchMapLocation(event)" style="display:flex;align-items:center;gap:6px;">
          <input id="map-search-q" type="text" placeholder="Search any street, area or city (e.g. GK2, Greater Kailash, London)" style="width:270px;padding:6px 9px;font-size:12px;" />
          <button type="submit" class="btn btn-primary btn-sm">Zoom Street</button>
        </form>
        <span id="map-search-status" style="font-size:11px;color:var(--primary);"></span>
        <select onchange="setRegion(this.value)" style="width:auto;min-width:190px;padding:6px 10px;">
          ${Object.keys(REGIONS).map((k) => `<option value="${k}" ${state.region === k ? "selected" : ""}>${escapeHtml(REGIONS[k].label)}</option>`).join("")}
        </select>
        <button type="button" class="btn btn-sm" onclick="fitAllMapMarkers()">Fit All Points</button>
        <button type="button" class="btn btn-sm" onclick="setMapZoom(2)">World</button>
        <button type="button" class="btn btn-sm" onclick="setMapZoom(5)">India</button>
        <button type="button" class="btn btn-sm" onclick="setMapZoom(13)">City</button>
        <button type="button" class="btn btn-sm" onclick="setMapZoom(19)">Street z19</button>
        <button type="button" class="btn btn-sm" onclick="setMapZoom(21)">House z21</button>
        <button type="button" class="btn btn-primary btn-sm" onclick="openStreetViewAtMapCenter()">Real Street View 360</button>
        <span id="map-zoom-badge" class="badge badge-info" style="font-size:11px;">Zoom 5 / 22</span>
      </div>
    </div>
  `;
}

function embeddedStreetViewBoxHtml(defaultLat, defaultLon, defaultTitle) {
  const lat = Number(defaultLat || 28.5417);
  const lon = Number(defaultLon || 77.2387);
  const title = defaultTitle || "Outer Ring Rd / Greater Kailash (Click any road on map to update)";
  return `
    <div id="mis-sv-card" class="card" style="margin-top:12px;border-color:#38bdf8;">
      <div class="card-title" style="flex-wrap:wrap;gap:8px;">
        <span><strong id="mis-sv-title">Real Street View 360: ${escapeHtml(title)}</strong><div id="mis-sv-coords" style="font-size:11px;color:var(--muted);font-weight:400;">${lat.toFixed(5)}, ${lon.toFixed(5)} | Real-world street-level view of people, cars, houses &amp; shops (click anywhere on the map to move)</div></span>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" onclick="rotateEmbeddedStreetView(0)">North</button>
          <button type="button" class="btn btn-sm" onclick="rotateEmbeddedStreetView(90)">East</button>
          <button type="button" class="btn btn-sm" onclick="rotateEmbeddedStreetView(180)">South</button>
          <button type="button" class="btn btn-sm" onclick="rotateEmbeddedStreetView(270)">West</button>
          <a id="mis-sv-ext" class="btn btn-primary btn-sm" target="_blank" rel="noopener" style="text-decoration:none;" href="https://www.google.com/maps/@?api=1&amp;map_action=pano&amp;viewpoint=${lat},${lon}">Open Fullscreen 360</a>
        </div>
      </div>
      <iframe id="mis-sv-iframe" src="https://maps.google.com/maps?q=&amp;layer=c&amp;cbll=${lat},${lon}&amp;cbp=12,0,0,0,0&amp;output=svembed" style="width:100%;height:380px;border:0;border-radius:10px;background:#050b16;display:block;" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen title="Real Street View 360"></iframe>
    </div>
  `;
}

function openEmbeddedStreetView(lat, lon, label, heading) {
  state.sv = { lat: Number(lat), lon: Number(lon), label: label || "Selected Street", heading: heading != null ? Number(heading) : ((state.sv && state.sv.heading) || 0) };
  const fr = document.getElementById("mis-sv-iframe");
  const ti = document.getElementById("mis-sv-title");
  const co = document.getElementById("mis-sv-coords");
  const ex = document.getElementById("mis-sv-ext");
  if (!fr) return;
  if (ti) ti.textContent = "Real Street View 360: " + state.sv.label;
  if (co) co.textContent = `${state.sv.lat.toFixed(5)}, ${state.sv.lon.toFixed(5)} | Heading ${state.sv.heading} deg | Click any road on map to inspect houses, shops & cars`;
  const key = localStorage.getItem("mis_gmaps_key") || "";
  fr.src = key
    ? `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(key)}&location=${state.sv.lat},${state.sv.lon}&heading=${state.sv.heading}&pitch=0`
    : `https://maps.google.com/maps?q=&layer=c&cbll=${state.sv.lat},${state.sv.lon}&cbp=12,${state.sv.heading},0,0,0&output=svembed`;
  if (ex) ex.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${state.sv.lat},${state.sv.lon}&heading=${state.sv.heading}`;
}

function rotateEmbeddedStreetView(h) {
  const s = state.sv || { lat: 28.5417, lon: 77.2387, label: "Selected Street" };
  openEmbeddedStreetView(s.lat, s.lon, s.label, h);
}

function openStreetViewAtMapCenter() {
  if (!state.mapInstance) return;
  const c = state.mapInstance.getCenter();
  openEmbeddedStreetView(c.lat, c.lng, "Current Map Center", 0);
  const card = document.getElementById("mis-sv-card");
  if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function localBannerHtml() {
  if (!isLocalMode()) return "";
  return `<div class="card" style="border-color:var(--warn);background:var(--warn-soft);padding:10px 14px;font-size:12.5px;"><strong>Local Interactive Preview (Backend Offline - Demo Data, Not Live Feeds):</strong> All command screens, maps, camera wall, sensors, and verification workflows work interactively in browser storage until the live FastAPI backend is reachable.</div>`;
}

function fitAllMapMarkers() {
  if (!state.mapInstance || !state.mapBoundsPoints || !state.mapBoundsPoints.length) return;
  const bounds = L.latLngBounds(state.mapBoundsPoints);
  if (bounds.isValid()) state.mapInstance.fitBounds(bounds.pad(0.18), { maxZoom: 16 });
}

function initLeaflet(elId, center, markers) {
  const el = document.getElementById(elId);
  if (!el || typeof L === "undefined") return;
  destroyMap();
  const r = REGIONS[state.region] || REGIONS.all;
  const pending = state.pendingMapFocus;
  const viewCenter = pending ? [pending.lat, pending.lon] : (state.region && state.region !== "all" ? r.center : (center || r.center));
  const viewZoom = pending ? pending.zoom : (state.region && state.region !== "all" ? r.zoom : 5);
  state.pendingMapFocus = null;

  const map = L.map(elId, {
    minZoom: 2,
    maxZoom: 22,
    worldCopyJump: true,
    zoomSnap: 0.5,
    zoomDelta: 1,
    scrollWheelZoom: true,
    doubleClickZoom: true,
    boxZoom: true,
    touchZoom: true,
    wheelPxPerZoomLevel: 85,
  }).setView(viewCenter, viewZoom);
  L.control.scale({ imperial: false }).addTo(map);
  state.searchMarker = null;

  const osmStreet = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxNativeZoom: 19,
    maxZoom: 22,
    attribution: "&copy; OpenStreetMap contributors",
  });

  const voyagerHD = L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    maxNativeZoom: 20,
    maxZoom: 22,
    subdomains: "abcd",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
  });

  const esriSat = L.layerGroup([
    L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 16,
      maxZoom: 22,
      attribution: "Tiles &copy; Esri World Imagery",
    }),
    L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 15,
      maxZoom: 22,
    }),
  ]);

  const cartoDark = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    maxNativeZoom: 20,
    maxZoom: 22,
    subdomains: "abcd",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
  });

  osmStreet.addTo(map);
  L.control.layers({
    "Houses, Streets & Shops (OSM 2-22)": osmStreet,
    "HD Streets & Landmarks (CARTO 2-22)": voyagerHD,
    "Satellite Hybrid (Aerial 2-22)": esriSat,
    "Tactical Dark (Carto 2-22)": cartoDark,
  }, null, { position: "topright" }).addTo(map);

  const colorMap = { camera: "#38bdf8", incident: "#f43f5e", sensor: "#f59e0b", shelter: "#10b981" };
  const filtered = markers.filter((m) => matchesRegion(`${m.city || ""} ${m.title || ""} ${m.sub || ""}`));
  const pts = [];
  filtered.forEach((m) => {
    const col = colorMap[m.kind] || "#38bdf8";
    pts.push([m.lat, m.lon]);
    const sv = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${m.lat},${m.lon}`;
    const camBtn = m.kind === "camera" && m.id ? `<button class="btn btn-primary btn-sm" onclick="openCameraLiveView('${escapeHtml(m.id)}')">Live CCTV View</button>` : "";
    L.circleMarker([m.lat, m.lon], {
      radius: m.kind === "incident" ? 9 : 7,
      color: "#ffffff",
      weight: 2,
      fillColor: col,
      fillOpacity: 0.9,
    }).addTo(map).bindPopup(
      `<strong>${escapeHtml(m.title)}</strong><br/>${escapeHtml(m.sub || "")}` +
      `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;">` +
      `${camBtn}<button class="btn btn-sm" onclick="zoomToStreet(${m.lat},${m.lon})">Zoom Street (z19)</button>` +
      `<a class="btn btn-sm" href="${sv}" target="_blank" rel="noopener" style="text-decoration:none;">Street View 360</a></div>`
    );
  });
  if (state.portal === "admin" && window.RLModules) {
    window.RLModules.renderMapOverlays(map, state);
    if (window.RL && window.RL.NODES) {
      window.RL.NODES.forEach((n) => pts.push([n.lat, n.lng]));
    }
  }
  state.mapBoundsPoints = pts;
  state.mapInstance = map;
  map.on("zoomend", updateMapZoomBadge);
  map.on("click", (e) => {
    if (document.getElementById("mis-sv-iframe")) {
      openEmbeddedStreetView(e.latlng.lat, e.latlng.lng, "Clicked Street");
    }
  });
  updateMapZoomBadge();
  setTimeout(() => {
    if (state.mapInstance === map) {
      map.invalidateSize();
      updateMapZoomBadge();
    }
  }, 150);
}

function telemetrySvgChart(kpis) {
  const total = Math.max(1, kpis.active_incidents + kpis.dispatched_units + kpis.pending_human_verification);
  const vPct = Math.round(((kpis.active_incidents - kpis.pending_human_verification) / total) * 100);
  return `
    <div style="display:flex;align-items:center;gap:16px;padding:6px 0;">
      <svg width="88" height="88" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="#1e3252" stroke-width="3.5"></circle>
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="#10b981" stroke-width="3.5" stroke-dasharray="${Math.max(12, vPct)} 100" stroke-linecap="round" transform="rotate(-90 18 18)"></circle>
        <text x="18" y="20" text-anchor="middle" fill="#f1f5f9" font-size="7.5" font-weight="800">${vPct}%</text>
      </svg>
      <div style="font-size:12px;line-height:1.6;">
        <div><strong style="color:#10b981;">Human-Verified Gate:</strong> Active</div>
        <div><strong style="color:#38bdf8;">Camera Nodes:</strong> ${kpis.cameras_registered} registered</div>
        <div><strong style="color:#f59e0b;">Multi-Sensor Checkpoints:</strong> ${kpis.sensors_registered} adapters</div>
      </div>
    </div>
  `;
}

function xrayVisualizerSvg() {
  return `
    <svg width="100%" height="120" viewBox="0 0 420 120" style="display:block;">
      <rect width="420" height="120" rx="8" fill="#030a17"></rect>
      <g stroke="#16325b" stroke-width="1">
        <line x1="0" y1="30" x2="420" y2="30"></line><line x1="0" y1="60" x2="420" y2="60"></line><line x1="0" y1="90" x2="420" y2="90"></line>
        <line x1="70" y1="0" x2="70" y2="120"></line><line x1="140" y1="0" x2="140" y2="120"></line><line x1="210" y1="0" x2="210" y2="120"></line><line x1="280" y1="0" x2="280" y2="120"></line><line x1="350" y1="0" x2="350" y2="120"></line>
      </g>
      <rect x="48" y="28" width="210" height="62" rx="6" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="1.5"></rect>
      <rect x="258" y="42" width="58" height="48" rx="5" fill="rgba(14,165,233,0.22)" stroke="#38bdf8" stroke-width="1.5"></rect>
      <circle cx="88" cy="96" r="12" fill="none" stroke="#94a3b8" stroke-width="2"></circle>
      <circle cx="222" cy="96" r="12" fill="none" stroke="#94a3b8" stroke-width="2"></circle>
      <circle cx="292" cy="96" r="12" fill="none" stroke="#94a3b8" stroke-width="2"></circle>
      <rect x="135" y="42" width="56" height="32" rx="3" fill="rgba(245,158,11,0.28)" stroke="#f59e0b" stroke-dasharray="4 3" stroke-width="1.5"></rect>
      <text x="142" y="61" fill="#fde68a" font-size="9" font-weight="700">DICOS ROI</text>
      <text x="12" y="16" fill="#7dd3fc" font-size="9.5" font-family="monospace">DICOS DUAL-ENERGY CARGO SCANNER - ADAPTER STANDBY</text>
    </svg>
  `;
}

function thermalVisualizerSvg() {
  return `
    <svg width="100%" height="120" viewBox="0 0 420 120" style="display:block;">
      <defs>
        <radialGradient id="lwirHot" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fef08a"></stop>
          <stop offset="45%" stop-color="#f97316"></stop>
          <stop offset="100%" stop-color="#4c1d95" stop-opacity="0"></stop>
        </radialGradient>
      </defs>
      <rect width="420" height="120" rx="8" fill="#120928"></rect>
      <ellipse cx="185" cy="64" rx="75" ry="42" fill="url(#lwirHot)"></ellipse>
      <ellipse cx="310" cy="70" rx="42" ry="26" fill="url(#lwirHot)" opacity="0.7"></ellipse>
      <rect x="150" y="38" width="70" height="50" fill="none" stroke="#fde047" stroke-dasharray="4 3" stroke-width="1.5"></rect>
      <text x="12" y="16" fill="#e9d5ff" font-size="9.5" font-family="monospace">LWIR THERMAL SPECTRUM (8-14 um) - AWAITING HARDWARE</text>
      <text x="154" y="33" fill="#fde047" font-size="9" font-family="monospace">PEAK: DEMO CALIBRATION</text>
    </svg>
  `;
}

async function computeSha256Hex(text) {
  if (window.crypto && window.crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `demo_hash_${Date.now().toString(16)}`;
}

async function renderCitizen() {
  const main = document.getElementById("main-content");
  if (state.tab === "home") {
    let feed = null;
    try {
      feed = await apiFetch("/api/citizen/feed");
    } catch {
      updateConnPill(false);
      const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
      const pubAdvisories = demo.controls.find((c) => c.layer_key === "public_advisories")?.enabled !== false;
      feed = {
        banner_status: demo.open_sos > 0 ? "emergency" : "advisory",
        advisories: pubAdvisories ? demo.advisories : [],
        helplines: INDIA_HELPLINES,
      };
    }
    const badgeCls = feed.banner_status === "emergency" ? "badge-danger" : (feed.banner_status === "advisory" ? "badge-warn" : "badge-ok");
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Citizen Public Safety Feed</h1>
          <p class="page-sub">Verified government advisories, emergency helplines, and public hazard alerts.</p>
        </div>
        <span class="badge ${badgeCls}">Civic Status: ${escapeHtml(feed.banner_status)}</span>
      </div>
      ${localBannerHtml()}
      <div class="sos-banner">
        <div>
          <div style="font-size:19px;font-weight:900;">Emergency Assistance (24x7 India)</div>
          <div style="font-size:13px;opacity:0.92;margin-top:3px;">Dial 112 for immediate police, fire, or ambulance response, or send a one-tap SOS ticket.</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a href="tel:112" class="btn" style="background:#fff;color:#991b1b;text-decoration:none;">Dial 112 Now</a>
          <button class="btn" style="background:rgba(0,0,0,0.28);color:#fff;border-color:rgba(255,255,255,0.4);" onclick="switchTab('sos')">One-Tap SOS &amp; Hazard Report</button>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>Tap-to-Dial Official India Helplines</span><span class="badge badge-info">Offline Ready</span></div>
        <div class="helpline-grid">
          ${feed.helplines.map((h) => `<a href="tel:${escapeHtml(h.number)}" class="helpline-tile"><span class="helpline-num">${escapeHtml(h.number)}</span><span style="font-size:12px;font-weight:700;color:var(--muted);">${escapeHtml(h.label)}</span></a>`).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>Official Public Advisories</span><span class="badge badge-ok">${feed.advisories.length} Active</span></div>
        ${feed.advisories.length ? feed.advisories.map((a) => `
          <div style="padding:11px 0;border-bottom:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <strong>${escapeHtml(a.title)}</strong>
              <span class="badge badge-info">${escapeHtml(a.city)}</span>
            </div>
            <p style="margin:5px 0 0;color:var(--muted);font-size:13px;">${escapeHtml(a.body)}</p>
          </div>
        `).join("") : `<p style="color:var(--muted);">No active advisories published.</p>`}
      </div>
    `;
    return;
  }

  if (state.tab === "map") {
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Citizen Safe-Route &amp; Shelter Map</h1><p class="page-sub">Verified public hazards, trauma hospitals, and civil-defense shelters only. Raw CCTV is never exposed.</p></div></div>
      ${localBannerHtml()}
      ${tacticalPillBarHtml(false)}
      <div class="map-frame"><div id="citizen-map" class="map-box tall"></div></div>
      ${embeddedStreetViewBoxHtml(28.5417, 77.2387, "Outer Ring Rd / Greater Kailash, New Delhi")}
    `;
    let markers = [];
    try {
      const data = await apiFetch("/api/citizen/map");
      markers = [
        ...data.verified_public_incidents.map((i) => ({ lat: i.lat, lon: i.lon, city: i.city, kind: "incident", title: i.title, sub: `Verified Public Incident (${i.severity})` })),
        ...data.public_services.map((s) => ({ lat: s.lat, lon: s.lon, city: s.city, kind: "shelter", title: s.name, sub: s.asset_type })),
      ];
    } catch {
      updateConnPill(false);
      const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
      const showHaz = demo.controls.find((c) => c.layer_key === "verified_road_hazards")?.enabled !== false;
      const showSh = demo.controls.find((c) => c.layer_key === "shelters_hospitals")?.enabled !== false;
      if (showHaz) demo.incidents.filter((i) => i.verification_status === "verified" && i.public_approved).forEach((i) => markers.push({ lat: i.lat, lon: i.lon, city: i.city, kind: "incident", title: i.title, sub: `Verified Public Incident (${i.severity})` }));
      if (showSh) demo.civil_assets.forEach((a) => markers.push({ lat: a.lat, lon: a.lon, city: a.city, kind: "shelter", title: a.name, sub: `${a.asset_type} (${a.status})` }));
    }
    initLeaflet("citizen-map", [22.5937, 78.9629], markers);
    return;
  }

  if (state.tab === "sos") {
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">One-Tap SOS &amp; Civic Incident Report</h1><p class="page-sub">Every citizen report is SHA-256 hashed for BSA 2023 Sec. 63 chain of custody.</p></div></div>
      ${localBannerHtml()}
      <div class="grid-2">
        <div class="card">
          <div class="card-title"><span>Emergency SOS Signal</span><span class="badge badge-danger">Priority 1</span></div>
          <p style="font-size:13px;color:var(--muted);margin-top:0;">Immediately queues an SOS alert in the Command Centre Verification Desk.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-danger" onclick="sendCitizenSos()">Send Emergency SOS Signal</button>
            <a href="tel:112" class="btn" style="text-decoration:none;">Dial 112</a>
          </div>
          <div id="sos-status" style="margin-top:12px;font-size:13px;"></div>
        </div>
        <div class="card">
          <div class="card-title"><span>Report Road Hazard / Safety Tip</span><span class="badge badge-info">Hashed Evidence</span></div>
          <form class="form-grid" onsubmit="submitHazardReport(event)">
            <div><label>Type</label><select id="rep-type"><option value="road_hazard">Road Hazard / Crash</option><option value="waterlogging">Waterlogging / Flood</option><option value="public_safety_tip">Public Safety Tip</option></select></div>
            <div><label>City</label><input id="rep-city" value="Noida" required /></div>
            <div><label>Description</label><textarea id="rep-desc" rows="3" required placeholder="Describe what you observed"></textarea></div>
            <button class="btn btn-primary" type="submit">Submit Report</button>
          </form>
          <div id="rep-status" style="margin-top:10px;font-size:13px;"></div>
        </div>
      </div>
    `;
    return;
  }

  if (state.tab === "notices") {
    if (window.CrimeHub) await window.CrimeHub.renderCitizenNotices(main);
    return;
  }

  if (state.tab === "alerts") {
    let guides = [
      { title: "Fire / Smoke Evacuation", steps: ["Stay low beneath smoke where air is clearer.", "Use stairwells, never lifts or escalators.", "Dial 101 or 112 once safely outside."] },
      { title: "Road Crash First Aid (Good Samaritan Protected)", steps: ["Move to a safe shoulder and turn on hazard lights.", "Dial 112 or 108 immediately with highway Km marker.", "Do not move seriously injured people unless fire threatens."] },
      { title: "Urban Waterlogging / Flash Flood", steps: ["Avoid driving or walking through moving water.", "Move to higher ground and stay clear of downed power lines.", "Follow official NDMA SACHET CAP alerts."] },
      { title: "Earthquake Drop, Cover & Hold On", steps: ["Drop to hands and knees away from glass and tall shelves.", "Cover head and neck under a sturdy desk or table.", "After shaking stops, evacuate to an open assembly zone."] },
    ];
    try {
      const data = await apiFetch("/api/citizen/alerts");
      if (data.offline_guides && data.offline_guides.length) guides = data.offline_guides;
    } catch { updateConnPill(false); }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Civil-Defense Alerts &amp; Offline Survival Guides</h1><p class="page-sub">Cached by the PWA service worker for low-connectivity emergencies.</p></div></div>
      ${localBannerHtml()}
      <div class="grid-2">
        ${guides.map((g) => `<div class="card" style="margin-bottom:0;"><div class="card-title"><span>${escapeHtml(g.title)}</span><span class="badge badge-ok">Offline Ready</span></div><ol style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.55;color:var(--muted);">${g.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol></div>`).join("")}
      </div>
    `;
    return;
  }

  const prefs = JSON.parse(localStorage.getItem("mis_prefs") || '{"language":"en","location_radius_km":10}');
  main.innerHTML = `
    <div class="page-header"><div><h1 class="page-title">Citizen Sign In &amp; Preferences</h1><p class="page-sub">Simple 10-digit Indian mobile number + user-set 4-digit PIN.</p></div></div>
    ${renderPhoneAuthCard("citizen")}
    <div class="card">
      <div class="card-title"><span>Alert Radius &amp; Language</span></div>
      <form class="form-grid" onsubmit="saveCitizenSettings(event)">
        <div><label>Language</label><select id="set-lang"><option value="en" ${prefs.language === "en" ? "selected" : ""}>English</option><option value="hi" ${prefs.language === "hi" ? "selected" : ""}>Hindi</option></select></div>
        <div><label>Alert Radius (km)</label><input id="set-radius" type="number" value="${escapeHtml(prefs.location_radius_km || 10)}" min="1" max="100" /></div>
        <button class="btn btn-primary" type="submit">Save Preferences</button>
        <div id="set-status" style="font-size:13px;color:var(--ok);"></div>
      </form>
    </div>
  `;
}

function setAuthMode(mode) {
  state.authMode = mode;
  if (mode === "login") state.pendingSignup = null;
  render();
}

function normalizePhoneInput(raw) {
  let digits = String(raw || "").replace(/\D+/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

function getLocalPinStore() {
  try { return JSON.parse(localStorage.getItem("mis_local_pin_users") || "{}"); } catch { return {}; }
}
function saveLocalPinStore(store) {
  localStorage.setItem("mis_local_pin_users", JSON.stringify(store));
}

function renderPhoneAuthCard(defaultRole) {
  if (state.user && state.token) {
    return `
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <strong>Signed in as ${escapeHtml(state.user.full_name || "User")}</strong>
          <div style="font-size:12px;color:var(--muted);">Mobile: +91 ${escapeHtml(state.user.phone || "-")} | Role: ${escapeHtml((state.user && state.user.role) || "national_commander")}</div>
        </div>
        <button class="btn btn-sm" onclick="adminLogout()">Sign Out</button>
      </div>
    `;
  }
  const isSignup = state.authMode === "signup";
  const pending = state.pendingSignup;
  const prePhone = pending ? pending.phone : "";
  const prePin = pending ? pending.pin : "";
  return `
    <div class="card">
      <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm ${!isSignup ? "btn-primary" : ""}" onclick="setAuthMode('login')">Sign In</button>
        <button type="button" class="btn btn-sm ${isSignup ? "btn-primary" : ""}" onclick="setAuthMode('signup')">New User? Set 4-Digit PIN</button>
        ${defaultRole !== "citizen" ? `<button type="button" class="btn btn-sm" onclick="enterDemoCommandRoom()">1-Click Preview Command Room</button>` : ""}
      </div>
      ${pending ? `<div style="background:var(--primary-soft);border:1px solid var(--primary);padding:10px 12px;border-radius:8px;font-size:12.5px;margin-bottom:12px;">No account found for <strong>+91 ${escapeHtml(prePhone)}</strong>. We kept your mobile number and 4-digit PIN ready - add your name and city below to sign up and sign in immediately.</div>` : ""}
      <form class="form-grid" onsubmit="phoneAuthSubmit(event, '${escapeHtml(defaultRole)}')">
        <div><label>Mobile Number (10 digits)</label><input id="ph-num" type="tel" inputmode="numeric" maxlength="14" value="${escapeHtml(prePhone)}" placeholder="9876543210" ${pending ? "readonly" : ""} required /></div>
        <div><label>4-Digit PIN</label><input id="ph-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" value="${escapeHtml(prePin)}" placeholder="4 digits (e.g. 1234)" ${pending ? "readonly" : ""} required /></div>
        ${isSignup ? `<div><label>Full Name</label><input id="ph-name" type="text" placeholder="Enter your full name" autofocus required /></div><div><label>City / Jurisdiction</label><input id="ph-city" type="text" value="Noida" required /></div>` : ""}
        ${isSignup && !pending ? `<div><label>Confirm 4-Digit PIN</label><input id="ph-pin2" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="Re-enter 4-digit PIN" required /></div>` : ""}
        <button class="btn btn-primary" type="submit">${pending ? "Complete Quick Sign-Up & Sign In" : isSignup ? "Create Account & Set PIN" : "Sign In with Mobile + PIN"}</button>
        ${pending ? `<button type="button" class="btn btn-sm" onclick="setAuthMode('login')">Use a Different Number</button>` : ""}
        <div id="login-err" style="color:var(--danger);font-size:12.5px;"></div>
      </form>
    </div>
  `;
}

async function phoneAuthSubmit(ev, defaultRole) {
  ev.preventDefault();
  const out = document.getElementById("login-err");
  out.textContent = "";
  const isSignup = state.authMode === "signup";
  const pending = state.pendingSignup;
  const phone = normalizePhoneInput(document.getElementById("ph-num").value);
  const pin = String(document.getElementById("ph-pin").value || "").trim();
  const fullName = (document.getElementById("ph-name") || {}).value?.trim() || "";
  const jurisdiction = (document.getElementById("ph-city") || {}).value?.trim() || "Noida";

  if (phone.length !== 10) { out.textContent = "Please enter a valid 10-digit mobile number."; return; }
  if (!/^\d{4}$/.test(pin)) { out.textContent = "PIN must be exactly 4 digits."; return; }
  if (isSignup && !pending) {
    const pin2 = String((document.getElementById("ph-pin2") || {}).value || "").trim();
    if (pin !== pin2) { out.textContent = "Both 4-digit PIN entries must match."; return; }
  }

  const endpoint = isSignup ? "/api/auth/phone-signup" : "/api/auth/phone-login";
  const payload = isSignup
    ? { phone, pin, full_name: fullName || `User ${phone.slice(-4)}`, role: defaultRole, jurisdiction }
    : { phone, pin };

  try {
    const data = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(payload) });
    state.token = data.access_token;
    state.user = data.user;
    state.pendingSignup = null;
    state.authMode = "login";
    state.showAuthPanel = false;
    localStorage.setItem("mis_token", state.token);
    localStorage.setItem("mis_user", JSON.stringify(state.user));
    render();
    return;
  } catch (e) {
    const msg = String(e.message || "");
    if (!isSignup && (e.status === 404 || msg === "USER_NOT_FOUND")) {
      state.pendingSignup = { phone, pin };
      state.authMode = "signup";
      render();
      return;
    }
    const isNetworkErr = e instanceof TypeError || msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("network");
    if (!isNetworkErr) { out.textContent = msg; return; }
    updateConnPill(false);
    const store = getLocalPinStore();
    const pinHash = await computeSha256Hex(`mis_pin_v1:${phone}:${pin}`);
    if (!isSignup) {
      const rec = store[phone];
      if (!rec) { state.pendingSignup = { phone, pin }; state.authMode = "signup"; render(); return; }
      if (rec.pin_hash !== pinHash) { out.textContent = "Incorrect 4-digit PIN for this mobile number."; return; }
    } else {
      if (store[phone]) { out.textContent = "This mobile number already has a PIN on this device. Switch to Sign In."; return; }
      store[phone] = { id: `local_${phone}`, phone, full_name: fullName || `User ${phone.slice(-4)}`, role: defaultRole, jurisdiction, pin_hash: pinHash, local_only: true };
      saveLocalPinStore(store);
    }
    const rec = store[phone];
    state.token = `local_pin_${phone}`;
    state.user = { id: rec.id, phone: rec.phone, full_name: rec.full_name, role: rec.role, jurisdiction: rec.jurisdiction || "Noida", local_only: true };
    state.pendingSignup = null;
    state.authMode = "login";
    state.showAuthPanel = false;
    localStorage.setItem("mis_token", state.token);
    localStorage.setItem("mis_user", JSON.stringify(state.user));
    render();
  }
}

async function saveCitizenSettings(ev) {
  ev.preventDefault();
  const statusEl = document.getElementById("set-status");
  const language = document.getElementById("set-lang").value;
  const location_radius_km = Number(document.getElementById("set-radius").value || 10);
  localStorage.setItem("mis_prefs", JSON.stringify({ language, location_radius_km }));
  if (!isLocalMode() && state.token) {
    try {
      await apiFetch("/api/citizen/settings", { method: "PUT", body: JSON.stringify({ language, location_radius_km }) });
      statusEl.textContent = "Preferences saved to FastAPI account.";
      return;
    } catch { updateConnPill(false); }
  }
  statusEl.textContent = "Preferences saved locally on this device.";
}

async function sendCitizenSos() {
  const out = document.getElementById("sos-status");
  out.textContent = "Sending SOS...";
  try {
    const res = await apiFetch("/api/citizen/reports", {
      method: "POST",
      headers: { "Idempotency-Key": `sos_${Date.now()}` },
      body: JSON.stringify({ report_type: "sos", is_sos: true, description: "Citizen triggered one-tap SOS button", city: "Noida", lat: 28.5355, lon: 77.3910 }),
    });
    out.innerHTML = `<span class="badge badge-danger">Received by API</span> Ticket: <code>${escapeHtml(res.id)}</code>. Please also dial <strong>112</strong>.`;
  } catch {
    updateConnPill(false);
    const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
    const id = `sos_local_${Date.now().toString().slice(-5)}`;
    const hash = await computeSha256Hex(`${id}:sos:Noida`);
    demo.open_sos = (demo.open_sos || 0) + 1;
    demo.incidents.unshift({ id, title: "Citizen One-Tap SOS Signal (Local Demo)", city: "Noida", lat: 28.5355, lon: 77.3910, category_code: "CITIZEN_SOS", observed_sensor_cue: "Citizen triggered one-tap SOS button", ai_triage_score: 0.99, verification_status: "pending_human_verification", public_approved: false, severity: "critical", evidence_sha256: hash });
    demo.audit_logs.unshift({ action: "CITIZEN_SOS_CREATED", actor_role: "citizen", detail: `Created SOS ${id}`, entry_hash: hash.slice(0, 32) });
    saveDemoState(demo);
    out.innerHTML = `<span class="badge badge-danger">Queued Locally</span> Ticket: <code>${escapeHtml(id)}</code> added to Command Verification Desk. Dial <strong>112</strong> for real emergencies.`;
  }
}

async function submitHazardReport(ev) {
  ev.preventDefault();
  const out = document.getElementById("rep-status");
  const rType = document.getElementById("rep-type").value;
  const city = document.getElementById("rep-city").value.trim() || "Noida";
  const desc = document.getElementById("rep-desc").value.trim();
  try {
    const res = await apiFetch("/api/citizen/reports", {
      method: "POST",
      body: JSON.stringify({ report_type: rType, is_sos: false, description: desc, city, lat: 28.58, lon: 77.33 }),
    });
    out.innerHTML = `<span class="badge badge-ok">Submitted to API</span> Ticket: <code>${escapeHtml(res.id)}</code> (SHA-256: <code>${escapeHtml(res.evidence_sha256.slice(0, 12))}...</code>)`;
    ev.target.reset();
  } catch {
    updateConnPill(false);
    const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
    const id = `rep_local_${Date.now().toString().slice(-5)}`;
    const hash = await computeSha256Hex(`${id}:${rType}:${city}:${desc}`);
    demo.incidents.unshift({ id, title: `Citizen Report: ${rType.replace(/_/g, " ")}`, city, lat: 28.58, lon: 77.33, category_code: rType.toUpperCase(), observed_sensor_cue: desc, ai_triage_score: 0.78, verification_status: "pending_human_verification", public_approved: false, severity: "medium", evidence_sha256: hash });
    saveDemoState(demo);
    out.innerHTML = `<span class="badge badge-ok">Submitted Locally</span> Ticket: <code>${escapeHtml(id)}</code> (SHA-256: <code>${escapeHtml(hash.slice(0, 12))}...</code>)`;
    ev.target.reset();
  }
}

function adminLogout() {
  state.token = "";
  state.user = null;
  state.pendingSignup = null;
  localStorage.removeItem("mis_token");
  localStorage.removeItem("mis_user");
  render();
}

function buildAdminMarkers(data) {
  const markers = [];
  if (state.mapLayers.cameras) (data.cameras || []).forEach((c) => markers.push({ id: c.id, lat: c.lat, lon: c.lon, city: c.city, kind: "camera", title: `CAM: ${c.name}`, sub: `${c.legal_auth_ref || ""} (${c.adapter_status})` }));
  if (state.mapLayers.sensors) (data.sensors || []).forEach((s) => markers.push({ lat: s.lat, lon: s.lon, city: s.city, kind: "sensor", title: `SENSOR: ${s.name}`, sub: `${s.sensor_type} (${s.status || s.adapter_status})` }));
  if (state.mapLayers.incidents) (data.incidents || []).forEach((i) => markers.push({ lat: i.lat, lon: i.lon, city: i.city, kind: "incident", title: `INCIDENT: ${i.title}`, sub: `${i.verification_status} (AI ${i.ai_triage_score})` }));
  if (state.mapLayers.shelters) (data.civil_assets || data.civil_defense_assets || []).forEach((a) => markers.push({ lat: a.lat, lon: a.lon, city: a.city, kind: "shelter", title: a.name, sub: a.asset_type }));
  return markers;
}

async function renderAdmin() {
  const main = document.getElementById("main-content");
  if (state.showAuthPanel) {
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Sign In or Quick Sign-Up (10-Digit Mobile + 4-Digit PIN)</h1>
          <p class="page-sub">New numbers automatically carry into quick sign-up. Return anytime to the live Command Room.</p>
        </div>
        <button class="btn btn-sm" onclick="openAuthView()">Back to Command Room</button>
      </div>
      ${renderPhoneAuthCard("national_commander")}
    `;
    return;
  }

  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  const useLocal = isLocalMode();

  if (state.tab === "overview") {
    let ov = null;
    let mapData = { cameras: demo.cameras, sensors: demo.sensors, incidents: demo.incidents, civil_assets: demo.civil_assets };
    if (!useLocal) {
      try {
        const [ovRes, mRes] = await Promise.all([apiFetch("/api/admin/overview"), apiFetch("/api/admin/map")]);
        ov = ovRes;
        mapData = { cameras: mRes.cameras, sensors: mRes.sensors, incidents: ovRes.priority_triage_queue || [], civil_assets: mRes.civil_defense_assets };
      } catch { updateConnPill(false); }
    }
    if (!ov) {
      ov = {
        kpis: {
          active_incidents: demo.incidents.filter((i) => i.verification_status !== "dismissed").length,
          pending_human_verification: demo.incidents.filter((i) => i.verification_status === "pending_human_verification").length,
          dispatched_units: demo.dispatches.filter((d) => d.status !== "cleared").length,
          open_citizen_sos: demo.open_sos || 0,
          cameras_registered: demo.cameras.length,
          sensors_registered: demo.sensors.length,
        },
        priority_triage_queue: demo.incidents.slice(0, 6),
      };
    }
    const k = ov.kpis;
    main.innerHTML = `
      <div class="card" style="padding:0;overflow:hidden;border-color:#1e3252;margin-bottom:14px;">
        <div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(260px,1fr);align-items:center;background:linear-gradient(135deg,#040a17,#0d1d38);">
          <div style="padding:18px 20px;">
            <span class="badge badge-info" style="margin-bottom:8px;">NATIONAL PUBLIC SAFETY COMMAND &amp; CONTROL</span>
            <h1 class="page-title" style="margin:4px 0 6px;">National Situational Awareness Command Room</h1>
            <p class="page-sub" style="margin:0 0 12px;">Duty Officer: ${escapeHtml((state.user && state.user.full_name) || "Duty Commander (Preview)")} (${escapeHtml((state.user && state.user.role) || "national_commander")}) | Jurisdiction: ${escapeHtml((state.user && state.user.jurisdiction) || "All India")}</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-danger btn-sm" onclick="switchTab('crime-ops')">Crime &amp; Action Hub (Help / Fines / e-FIR)</button>
              <button class="btn btn-primary btn-sm" onclick="switchTab('map')">Open God's Eye Map</button>
              <button class="btn btn-sm" onclick="switchTab('cameras')">Street CCTV Wall</button>
              <button class="btn btn-sm" onclick="switchTab('crash-studio')">Crash Report Studio</button>
              ${state.token ? `<button class="btn btn-sm" onclick="adminLogout()">Sign Out</button>` : ""}
            </div>
          </div>
          <div style="position:relative;height:185px;">
            <img src="assets/command-center-wall.webp" alt="National Command Center visual" style="width:100%;height:100%;object-fit:cover;display:block;" />
            <span style="position:absolute;bottom:8px;right:8px;background:rgba(3,7,18,0.84);color:#94a3b8;font-size:10px;padding:3px 7px;border-radius:5px;">Reference Visual - Live Feeds Require Agency Auth</span>
          </div>
        </div>
      </div>
      ${localBannerHtml()}
      <div class="kpi-strip">
        <div class="kpi-card" style="--accent-line:#38bdf8;"><div class="kpi-label">Active Incidents</div><div class="kpi-val">${k.active_incidents}</div><div class="kpi-foot">Tracked national cues</div></div>
        <div class="kpi-card" style="--accent-line:#f59e0b;"><div class="kpi-label">Pending Human Gate</div><div class="kpi-val" style="color:var(--warn);">${k.pending_human_verification}</div><div class="kpi-foot">Blocks auto-dispatch</div></div>
        <div class="kpi-card" style="--accent-line:#10b981;"><div class="kpi-label">Dispatched Fleet</div><div class="kpi-val" style="color:var(--ok);">${k.dispatched_units}</div><div class="kpi-foot">Verified responders</div></div>
        <div class="kpi-card" style="--accent-line:#f43f5e;"><div class="kpi-label">Open Citizen SOS</div><div class="kpi-val" style="color:var(--danger);">${k.open_citizen_sos}</div><div class="kpi-foot">Priority 1 signals</div></div>
        <div class="kpi-card" style="--accent-line:#818cf8;"><div class="kpi-label">CCTV Nodes</div><div class="kpi-val">${k.cameras_registered}</div><div class="kpi-foot">RTSP/WebRTC wall</div></div>
        <div class="kpi-card" style="--accent-line:#06b6d4;"><div class="kpi-label">Checkpoint Sensors</div><div class="kpi-val">${k.sensors_registered}</div><div class="kpi-foot">X-Ray / LWIR / ETD</div></div>
      </div>
      ${tacticalPillBarHtml(true)}
      <div class="ops-split">
        <div class="map-frame"><div id="overview-map" class="map-box"></div></div>
        <div>
          <div class="card" style="margin-bottom:12px;">
            <div class="card-title"><span>Live Verification Telemetry</span><span class="badge badge-ok">Human-in-Loop</span></div>
            ${telemetrySvgChart(k)}
          </div>
          <div class="card" style="margin-bottom:0;">
            <div class="card-title"><span>Priority Triage Queue</span><button class="btn btn-primary btn-sm" onclick="switchTab('incidents')">Full Desk</button></div>
            ${ov.priority_triage_queue.length ? ov.priority_triage_queue.map((i) => `
              <div class="triage-item ${i.severity === "critical" ? "critical" : i.verification_status === "verified" ? "verified" : ""}">
                <div style="display:flex;justify-content:space-between;gap:6px;">
                  <strong style="font-size:12.5px;">${escapeHtml(i.title)}</strong>
                  <span class="badge ${i.verification_status === "verified" ? "badge-ok" : "badge-warn"}">${escapeHtml(i.verification_status === "pending_human_verification" ? "Pending" : i.verification_status)}</span>
                </div>
                <div style="font-size:11.5px;color:var(--muted);margin-top:3px;">${escapeHtml(i.city || "India")} | <code>${escapeHtml(i.category_code)}</code></div>
                <div class="conf-bar"><div class="conf-fill" style="width:${Math.round(Number(i.ai_triage_score || 0.8) * 100)}%;"></div></div>
                ${i.verification_status === "pending_human_verification" ? `<div style="display:flex;gap:6px;margin-top:6px;"><button class="btn btn-primary btn-sm" onclick="verifyIncident('${escapeHtml(i.id)}','verify')">Verify &amp; Publish</button><button class="btn btn-sm" onclick="verifyIncident('${escapeHtml(i.id)}','dismiss')">Dismiss</button></div>` : ""}
              </div>
            `).join("") : `<p style="font-size:12.5px;color:var(--muted);">No incidents queued.</p>`}
          </div>
        </div>
      </div>
    `;
    initLeaflet("overview-map", [22.5937, 78.9629], buildAdminMarkers(mapData));
    return;
  }

  if (state.tab === "crime-ops") {
    if (window.CrimeHub) await window.CrimeHub.renderAdminCrimeHub(main);
    return;
  }

  if (state.tab === "map") {
    let mapData = { cameras: demo.cameras, sensors: demo.sensors, incidents: demo.incidents, civil_assets: demo.civil_assets };
    if (!useLocal) {
      try {
        const m = await apiFetch("/api/admin/map");
        mapData = { cameras: m.cameras, sensors: m.sensors, incidents: [], civil_assets: m.civil_defense_assets };
      } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">God's Eye World-to-Street Tactical Map</h1><p class="page-sub">Zoom 2 (World) to Zoom 22 (Ultra-HD Street/Lane Magnification) with Satellite Hybrid &amp; OSM layers.</p></div></div>
      ${localBannerHtml()}
      ${tacticalPillBarHtml(true)}
      <div class="map-frame"><div id="admin-map" class="map-box tall"></div></div>
      ${embeddedStreetViewBoxHtml(28.5417, 77.2387, "Outer Ring Rd / Greater Kailash, New Delhi")}
    `;
    initLeaflet("admin-map", [22.5937, 78.9629], buildAdminMarkers(mapData));
    return;
  }

  if (state.tab === "cameras") {
    let cameras = demo.cameras.slice();
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/cameras"); if (d.cameras && d.cameras.length) cameras = d.cameras.slice(); } catch { updateConnPill(false); }
    }
    const existingIds = new Set(cameras.map((c) => c.id));
    if (window.RL && window.RL.NODES) {
      const regCity = { ncr: "Noida / Delhi-NCR", nagpur: "Nagpur", sam: "Maharashtra (Samruddhi)", attari: "Attari / Punjab" };
      window.RL.NODES.filter((n) => n.kind === "camera").forEach((n) => {
        if (existingIds.has(n.id)) return;
        cameras.push({
          id: n.id,
          name: n.name,
          city: regCity[n.region] || n.region,
          lat: n.lat,
          lon: n.lng,
          legal_auth_ref: `ROADLENS-${n.id}`,
          adapter_status: "awaiting_authorized_credentials",
          stream_protocol: "HLS/WebRTC/RTSP",
          speed_limit: n.limit || 60,
          lanes: n.lanes || 4,
          bearing: n.bearing || 90,
        });
      });
    }
    const streamMap = getAttachedStreams();
    const filterQ = (state.camFilter || "").trim().toLowerCase();
    let regionalCams = cameras.filter((c) => matchesRegion(`${c.city} ${c.name}`));
    if (filterQ) regionalCams = regionalCams.filter((c) => `${c.name} ${c.city} ${c.id}`.toLowerCase().includes(filterQ));
    if (state.focusCamId) {
      regionalCams.sort((a, b) => (a.id === state.focusCamId ? -1 : b.id === state.focusCamId ? 1 : 0));
    }
    const liveCount = regionalCams.filter((c) => Boolean(streamMap[c.id])).length;
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Complete Street &amp; Road CCTV Live Video Wall (${regionalCams.length} Streets / Roads)</h1>
          <p class="page-sub">Every available corridor street camera with real-time road telemetry HUD, DPDP privacy mask, HLS/MJPEG/MP4 live stream attachment, local webcam test, and 360 Street View. Attached live streams: <strong>${liveCount}</strong>.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="cam-search-inp" type="text" value="${escapeHtml(state.camFilter || "")}" placeholder="Filter street or road..." oninput="setCamFilter(this.value)" style="width:200px;padding:6px 10px;" />
          <button class="btn btn-sm" onclick="togglePrivacyMask()">${state.showPrivacyMask ? "Hide" : "Show"} Privacy Mask</button>
        </div>
      </div>
      ${localBannerHtml()}
      ${tacticalPillBarHtml(false)}
      <div class="cam-grid">
        ${regionalCams.length ? regionalCams.map((c) => {
          const liveUrl = streamMap[c.id] || "";
          const isFocused = state.focusCamId === c.id;
          const svUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c.lat},${c.lon}`;
          return `
          <div class="cam-tile" style="${isFocused ? "border-color:#38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,0.35);" : ""}">
            <div class="cam-hud" style="position:relative;padding:0;overflow:hidden;min-height:195px;background:#030916;">
              ${liveUrl ? renderLiveStreamSlot(c.id, liveUrl) : `<canvas class="cctv-sim-canvas" data-cam-id="${escapeHtml(c.id)}" data-cam-name="${escapeHtml(c.name)}" data-cam-lanes="${escapeHtml(c.lanes || 4)}" data-cam-limit="${escapeHtml(c.speed_limit || 60)}" width="420" height="210" style="width:100%;height:195px;display:block;"></canvas>`}
              <div style="position:absolute;top:8px;left:8px;right:8px;display:flex;justify-content:space-between;align-items:center;gap:6px;pointer-events:none;">
                <span class="badge ${liveUrl ? "badge-ok" : "badge-warn"}">${liveUrl ? "LIVE STREAM" : "DEMO TELEMETRY | CONNECT STREAM"}</span>
                <code style="background:rgba(3,7,18,0.86);color:#38bdf8;font-size:10px;">${escapeHtml(c.id)}</code>
              </div>
              ${state.showPrivacyMask ? `<div class="cam-mask-box" style="pointer-events:none;">DPDP PRIVACY MASK</div>` : ""}
              <div style="position:absolute;bottom:6px;left:8px;right:8px;font-size:10.5px;color:#e2e8f0;display:flex;justify-content:space-between;font-family:monospace;background:rgba(3,7,18,0.72);padding:3px 6px;border-radius:4px;pointer-events:none;">
                <span>${escapeHtml(c.city)}</span>
                <span>${Number(c.lat).toFixed(4)}, ${Number(c.lon).toFixed(4)}</span>
              </div>
            </div>
            <div class="cam-meta">
              <strong>${escapeHtml(c.name)}</strong>
              <div style="font-size:11px;color:var(--muted);margin-top:2px;">${escapeHtml(c.legal_auth_ref || "")} | ${escapeHtml(c.stream_protocol || "HLS/RTSP")}</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">
                <button class="btn btn-primary btn-sm" onclick="promptAttachStream('${escapeHtml(c.id)}', '${escapeHtml(c.name)}')">${liveUrl ? "Change Stream" : "Attach Live URL"}</button>
                <button class="btn btn-sm" onclick="attachLocalWebcamToCam('${escapeHtml(c.id)}')">Local Webcam</button>
                <button class="btn btn-sm" onclick="jumpMapToCamera(${c.lat}, ${c.lon})">Zoom Map (z19)</button>
                <a class="btn btn-sm" href="${svUrl}" target="_blank" rel="noopener" style="text-decoration:none;">Street View 360</a>
                ${liveUrl ? `<button class="btn btn-sm" onclick="detachCameraStream('${escapeHtml(c.id)}')">Disconnect</button>` : ""}
              </div>
            </div>
          </div>`;
        }).join("") : `<div class="card">No street/road cameras match this filter.</div>`}
      </div>
      <div class="card">
        <div class="card-title"><span>Register Authorized Street / Road Camera Node (POST /api/admin/cameras)</span></div>
        <form class="form-grid" onsubmit="registerCameraNode(event)">
          <div><label>Street / Road Camera Name</label><input id="cam-name" placeholder="e.g. Noida Expressway Sector 94 Gantry" required /></div>
          <div><label>City / Region</label><input id="cam-city" value="Noida" required /></div>
          <div><label>RTSP / HLS Stream URI</label><input id="cam-rtsp" value="rtsp://awaiting-authorized-gateway/cam01" required /></div>
          <div><label>Legal Authorization Reference</label><input id="cam-ref" placeholder="e.g. UP-ICCC-2026-099" required /></div>
          <button class="btn btn-primary" type="submit">Register Camera Node</button>
        </form>
      </div>
    `;
    initAttachedHlsPlayers(regionalCams, streamMap);
    startCctvWallLoop();
    return;
  }

  if (state.tab === "crash-studio") {
    if (window.RLModules) window.RLModules.renderCrashStudio(main);
    return;
  }

  if (state.tab === "sensors") {
    let adapters = demo.sensors;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/sensors"); adapters = d.adapters || adapters; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Checkpoint X-Ray (DICOS), LWIR Thermal &amp; ETD Sensors</h1><p class="page-sub">Visual calibration consoles. Physical hardware stays honestly labeled awaiting_authorized_credentials.</p></div></div>
      ${localBannerHtml()}
      <div id="rl-xray-mount"></div>
      <div class="sensor-vis-grid">
        <div class="card" style="margin-bottom:0;">
          <div class="card-title"><span>Cargo X-Ray DICOS Visualizer</span><span class="badge badge-warn">Awaiting Credentials</span></div>
          <div class="sensor-screen">${xrayVisualizerSvg()}</div>
          <div style="font-size:12px;color:var(--muted);">Requires: <code>DICOS_PORTAL_HOST, DICOS_MTLS_CERT_PATH</code></div>
        </div>
        <div class="card" style="margin-bottom:0;">
          <div class="card-title"><span>Perimeter LWIR Thermal Spectrum</span><span class="badge badge-warn">Awaiting Credentials</span></div>
          <div class="sensor-screen">${thermalVisualizerSvg()}</div>
          <div style="font-size:12px;color:var(--muted);">Requires: <code>LWIR_RTSP_URI, LWIR_API_TOKEN</code></div>
        </div>
      </div>
      <div class="grid-2">
        ${adapters.map((a) => `<div class="card" style="margin-bottom:0;"><div class="card-title"><span>${escapeHtml(a.name)}</span><span class="badge badge-warn">${escapeHtml(a.status)}</span></div><p style="font-size:12px;color:var(--muted);margin:4px 0 0;">Required env: <code>${escapeHtml((a.required_env_vars || []).join(", "))}</code></p></div>`).join("")}
      </div>
      <div class="card">
        <div class="card-title"><span>Ingest Synthetic Sensor Cue (POST /api/admin/sensors/ingest)</span></div>
        <form class="form-grid" onsubmit="ingestSensorCue(event)">
          <div><label>Sensor Type</label><select id="sen-type"><option value="xray_dicos">Cargo X-Ray (DICOS)</option><option value="lwir_thermal">LWIR Thermal Spike</option><option value="etd_trace">Explosive Trace Detector (ETD)</option></select></div>
          <div><label>City / Checkpoint</label><input id="sen-city" value="Attari" required /></div>
          <div><label>Observed Physical Signal</label><input id="sen-sig" placeholder="e.g. High-density shielded void detected in rear axle bay" required /></div>
          <button class="btn btn-primary" type="submit">Send Cue to Human Verification Desk</button>
        </form>
      </div>
    `;
    if (window.RLModules) window.RLModules.renderXraySimulator(document.getElementById("rl-xray-mount"));
    return;
  }

  if (state.tab === "incidents") {
    let incidents = demo.incidents;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/incidents"); incidents = d.incidents || incidents; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Incident Triage &amp; Human Verification Desk</h1><p class="page-sub">Responder dispatch is hard-blocked (409 Conflict) until a human officer verifies the observed cue.</p></div></div>
      ${localBannerHtml()}
      <div class="card">
        <div class="card-title"><span>Create Synthetic Incident Cue (POST /api/admin/incidents)</span></div>
        <form class="form-grid" onsubmit="injectSyntheticIncident(event)">
          <div><label>Incident Title</label><input id="inc-title" placeholder="e.g. Smoke Plume Near Industrial Sector" required /></div>
          <div><label>Category Code</label><select id="inc-cat"><option value="ROAD_CRASH">ROAD_CRASH</option><option value="FIRE_SMOKE">FIRE_SMOKE</option><option value="FLOOD_HAZARD">FLOOD_HAZARD</option><option value="CHECKPOINT_ANOMALY">CHECKPOINT_ANOMALY</option></select></div>
          <div><label>City</label><input id="inc-city" value="Noida" required /></div>
          <div><label>Observed Sensor Cue</label><input id="inc-cue" placeholder="Observable physical cue (zero predictive profiling)" required /></div>
          <button class="btn btn-primary" type="submit">Queue for Human Verification</button>
        </form>
      </div>
      <div class="card">
        <table><thead><tr><th>Incident</th><th>Observed Cue</th><th>AI Score</th><th>SHA-256</th><th>Decision</th></tr></thead><tbody>
        ${incidents.length ? incidents.map((i) => `
          <tr>
            <td><strong>${escapeHtml(i.title)}</strong><div style="font-size:11.5px;color:var(--muted);">${escapeHtml(i.city)}</div></td>
            <td>${escapeHtml(i.observed_sensor_cue)}</td>
            <td>${escapeHtml(i.ai_triage_score)}</td>
            <td><code>${escapeHtml(String(i.evidence_sha256 || "").slice(0, 12))}...</code></td>
            <td>${i.verification_status === "pending_human_verification"
              ? `<button class="btn btn-primary btn-sm" onclick="verifyIncident('${escapeHtml(i.id)}','verify')">Verify &amp; Publish</button> <button class="btn btn-sm" onclick="verifyIncident('${escapeHtml(i.id)}','dismiss')">Dismiss</button>`
              : `<span class="badge ${i.verification_status === "verified" ? "badge-ok" : "badge-info"}">${escapeHtml(i.verification_status)}</span>`}</td>
          </tr>
        `).join("") : `<tr><td colspan="5">No incidents yet.</td></tr>`}
        </tbody></table>
      </div>
    `;
    return;
  }

  if (state.tab === "public-controls") {
    let controls = demo.controls;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/public-controls"); controls = d.controls || controls; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Public Visibility Controller</h1><p class="page-sub">Raw CCTV, tactical responder positions, suspect IDs, and unverified sensor hits are hard-locked private.</p></div></div>
      ${localBannerHtml()}
      <div class="card">
        <table><thead><tr><th>Layer</th><th>Status</th><th>Action</th></tr></thead><tbody>
        ${controls.map((c) => `
          <tr>
            <td><strong>${escapeHtml(c.label)}</strong><div style="font-size:11.5px;color:var(--muted);">${escapeHtml(c.description)}</div></td>
            <td>${c.locked_private ? `<span class="badge badge-danger">Locked Private</span>` : (c.enabled ? `<span class="badge badge-ok">Visible to Citizens</span>` : `<span class="badge badge-warn">Hidden</span>`)}</td>
            <td>${c.locked_private ? "-" : `<button class="btn btn-sm" onclick="toggleLayer('${escapeHtml(c.layer_key)}', ${!c.enabled})">${c.enabled ? "Hide" : "Show"}</button>`}</td>
          </tr>
        `).join("")}
        </tbody></table>
      </div>
      <div class="card">
        <div class="card-title"><span>Publish Official Citizen Advisory (POST /api/admin/advisories)</span></div>
        <form class="form-grid" onsubmit="publishAdvisory(event)">
          <div><label>City / Region</label><input id="adv-city" value="Noida / Delhi-NCR" required /></div>
          <div><label>Headline</label><input id="adv-title" placeholder="e.g. Traffic Diversion on Sector 18 Underpass" required /></div>
          <div><label>Advisory Details</label><textarea id="adv-body" rows="2" placeholder="Clear instructions for citizens" required></textarea></div>
          <button class="btn btn-primary" type="submit">Publish to Citizen Feed</button>
        </form>
      </div>
    `;
    return;
  }

  if (state.tab === "dispatch") {
    let dispatches = demo.dispatches;
    let incidents = demo.incidents;
    if (!useLocal) {
      try {
        const [dRes, iRes] = await Promise.all([apiFetch("/api/admin/dispatch"), apiFetch("/api/admin/incidents")]);
        dispatches = dRes.dispatches || dispatches;
        incidents = iRes.incidents || incidents;
      } catch { updateConnPill(false); }
    }
    const verifiedIncidents = incidents.filter((i) => i.verification_status === "verified");
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Responder Dispatch &amp; Fleet Console</h1><p class="page-sub">Only human-verified incidents can be dispatched to field responders.</p></div></div>
      ${localBannerHtml()}
      <div class="card">
        <div class="card-title"><span>Dispatch Verified Responder Unit (POST /api/admin/dispatch)</span></div>
        <form class="form-grid" onsubmit="dispatchUnit(event)">
          <div><label>Verified Incident</label><select id="dsp-inc" required>${verifiedIncidents.length ? verifiedIncidents.map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.title)} (${escapeHtml(i.city)})</option>`).join("") : `<option value="">Verify an incident first in Verification Desk</option>`}</select></div>
          <div><label>Unit Callsign</label><input id="dsp-call" placeholder="e.g. UP-112-PRV-08" required /></div>
          <div><label>Unit Type</label><select id="dsp-type"><option value="police_prv">Police PRV (112)</option><option value="ambulance_108">Ambulance (108)</option><option value="fire_tender">Fire Tender (101)</option><option value="ndrf_team">NDRF Rescue</option></select></div>
          <button class="btn btn-primary" type="submit" ${verifiedIncidents.length ? "" : "disabled"}>Dispatch Unit</button>
        </form>
      </div>
      <div class="card">
        <table><thead><tr><th>Callsign</th><th>Type</th><th>Incident</th><th>Status</th></tr></thead><tbody>
        ${dispatches.length ? dispatches.map((d) => `<tr><td><strong>${escapeHtml(d.unit_callsign)}</strong></td><td><code>${escapeHtml(d.unit_type)}</code></td><td><code>${escapeHtml(d.incident_id || "-")}</code></td><td><span class="badge badge-info">${escapeHtml(d.status)}</span></td></tr>`).join("") : `<tr><td colspan="4">No active dispatches.</td></tr>`}
        </tbody></table>
      </div>
    `;
    return;
  }

  if (state.tab === "road-safety") {
    let fixes = demo.road_fixes;
    let note = "Engineering fixes linked to corridor crash blackspots (MoRTH / NHAI audit framework).";
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/road-safety"); fixes = d.engineering_fixes || fixes; note = d.data_source_note || note; } catch { updateConnPill(false); }
    }
    main.innerHTML = `<div class="page-header"><div><h1 class="page-title">Road Safety &amp; Near-Miss Greyspot Fix Engine</h1><p class="page-sub">${escapeHtml(note)}</p></div></div>${localBannerHtml()}<div id="rl-fixes-mount"></div><div class="card"><div class="card-title"><span>Backend Corridor Engineering Interventions</span></div><table><thead><tr><th>Corridor</th><th>Status</th><th>Engineering Intervention</th></tr></thead><tbody>${fixes.map((f) => `<tr><td><strong>${escapeHtml(f.corridor_name)}</strong></td><td><span class="badge ${f.status === "completed" ? "badge-ok" : "badge-warn"}">${escapeHtml(f.status)}</span></td><td>${escapeHtml(f.intervention)}</td></tr>`).join("")}</tbody></table></div>`;
    if (window.RLModules) window.RLModules.renderRoadFixesEngine(document.getElementById("rl-fixes-mount"));
    return;
  }

  if (state.tab === "taxonomy") {
    let cats = demo.taxonomy;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/taxonomy"); cats = d.categories || cats; } catch { updateConnPill(false); }
    }
    main.innerHTML = `<div class="page-header"><div><h1 class="page-title">Observable-Cue Safety Taxonomy</h1><p class="page-sub">Strictly observable physical and sensor cues. Zero predictive personal profiling.</p></div></div>${localBannerHtml()}<div class="card"><table><thead><tr><th>Code</th><th>Label</th><th>Observable Cues</th><th>Severity</th></tr></thead><tbody>${cats.map((c) => `<tr><td><code>${escapeHtml(c.code)}</code></td><td><strong>${escapeHtml(c.label)}</strong></td><td>${escapeHtml(c.observable_cues)}</td><td><span class="badge badge-warn">${escapeHtml(c.default_severity)}</span></td></tr>`).join("")}</tbody></table></div>`;
    return;
  }

  if (state.tab === "civil-defense") {
    let assets = demo.civil_assets;
    let fallbackStatus = "awaiting_authorized_credentials (LoRa / Cell-Broadcast gateway)";
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/civil-defense"); assets = d.assets || assets; fallbackStatus = d.mesh_sms_fallback_status || fallbackStatus; } catch { updateConnPill(false); }
    }
    main.innerHTML = `<div class="page-header"><div><h1 class="page-title">Civil-Defense Readiness</h1><p class="page-sub">Mesh/SMS fallback status: ${escapeHtml(fallbackStatus)}</p></div></div>${localBannerHtml()}<div class="card"><table><thead><tr><th>Asset</th><th>Type</th><th>City</th><th>Status</th></tr></thead><tbody>${assets.map((a) => `<tr><td><strong>${escapeHtml(a.name)}</strong></td><td><code>${escapeHtml(a.asset_type)}</code></td><td>${escapeHtml(a.city)}</td><td><span class="badge badge-ok">${escapeHtml(a.status)}</span></td></tr>`).join("")}</tbody></table></div>`;
    return;
  }

  if (state.tab === "drishti") {
    let drishtiInfo = { drishti_connection: { connected: false, base_url: "http://127.0.0.1:8001", error: "Sign in to check live Drishti AI integration" }, incidents_ingested_from_drishti: 0, verified_webhooks_received: 0, recent_webhooks: [] };
    if (!useLocal) {
      try { drishtiInfo = await apiFetch("/api/admin/drishti/health"); } catch { updateConnPill(false); }
    }
    const conn = drishtiInfo.drishti_connection || {};
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Drishti AI Intelligence Integration</h1>
          <p class="page-sub">Authenticated service-to-service visual/temporal intelligence API &amp; HMAC-SHA256 signed webhook receiver. All ingested cues require mandatory human verification.</p>
        </div>
        <span class="badge ${conn.connected ? "badge-ok" : "badge-warn"}">${conn.connected ? "DRISHTI CONNECTED (" + conn.latency_ms + " ms)" : "DRISHTI STANDBY"}</span>
      </div>
      ${localBannerHtml()}
      <div class="grid-3">
        <div class="card"><div class="card-title"><span>Drishti Endpoint</span></div><code>${escapeHtml(conn.base_url || "-")}</code></div>
        <div class="card"><div class="card-title"><span>Ingested Incidents</span></div><strong>${drishtiInfo.incidents_ingested_from_drishti || 0}</strong></div>
        <div class="card"><div class="card-title"><span>Verified HMAC Webhooks</span></div><strong>${drishtiInfo.verified_webhooks_received || 0}</strong></div>
      </div>
      <div class="card">
        <div class="card-title"><span>Delegate Multi-Frame Sequence Analysis to Drishti AI</span></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
          <select id="drishti-scenario">
            <option value="collision_course">Vehicle Collision Course / Impact</option>
            <option value="fire_plume">Developing Fire Plume</option>
            <option value="wrong_way">Wrong-Side Driving (Optical Flow)</option>
            <option value="crowd_surge">Crowd / Motion Surge</option>
            <option value="unattended_object">Unattended Static Object Dwell</option>
          </select>
          <select id="drishti-cond">
            <option value="daylight_clear">Daylight Clear</option>
            <option value="low_light_night">Low-Light Night</option>
            <option value="fog_low_contrast">Fog / Low Contrast</option>
          </select>
          <input id="drishti-city" value="Noida" placeholder="City" />
          <button class="btn btn-primary btn-sm" onclick="runDrishtiDelegatedAnalysis()">Analyze via Drishti AI</button>
        </div>
        <pre id="drishti-run-out" style="margin-top:10px;font-size:12px;overflow:auto;">Ready to send authenticated request to Drishti AI /api/v1/analyze/video/synthetic.</pre>
      </div>
      <div class="card">
        <div class="card-title"><span>Verified Webhook Inbox (/api/webhooks/drishti)</span></div>
        <table><thead><tr><th>Delivery ID</th><th>Event</th><th>Verified</th><th>Incident ID</th><th>Received</th></tr></thead>
        <tbody>${(drishtiInfo.recent_webhooks || []).map((w) => `<tr><td><code>${escapeHtml(w.delivery_id)}</code></td><td>${escapeHtml(w.event_type)}</td><td><span class="badge badge-ok">${w.verified ? "HMAC OK" : "FAIL"}</span></td><td><code>${escapeHtml(w.incident_id || "-")}</code></td><td>${escapeHtml(w.received_at)}</td></tr>`).join("") || '<tr><td colspan="5">No webhooks received yet.</td></tr>'}</tbody></table>
      </div>
    `;
    return;
  }

  if (state.tab === "analytics") {
    let stats = { incidents_by_category: [], incidents_by_severity: [], dispatch_status_breakdown: [] };
    if (!useLocal) {
      try { stats = await apiFetch("/api/admin/analytics/response-times"); } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Analytics &amp; Response Reports</h1><p class="page-sub">Live SQLite incident category, severity, verification, and responder dispatch breakdown.</p></div></div>
      ${localBannerHtml()}
      <div class="grid-2">
        <div class="card"><div class="card-title"><span>Incidents by Category</span></div><table><thead><tr><th>Category</th><th>Total</th><th>Verified</th></tr></thead><tbody>${(stats.incidents_by_category || []).map((r) => `<tr><td><code>${escapeHtml(r.category_code)}</code></td><td>${r.total}</td><td>${r.verified}</td></tr>`).join("") || '<tr><td colspan="3">No incidents recorded.</td></tr>'}</tbody></table></div>
        <div class="card"><div class="card-title"><span>Dispatch Status Breakdown</span></div><table><thead><tr><th>Status</th><th>Count</th></tr></thead><tbody>${(stats.dispatch_status_breakdown || []).map((r) => `<tr><td><code>${escapeHtml(r.status)}</code></td><td>${r.total}</td></tr>`).join("") || '<tr><td colspan="2">No dispatches recorded.</td></tr>'}</tbody></table></div>
      </div>
    `;
    return;
  }

  let evList = demo.evidence;
  let audList = demo.audit_logs;
  if (!useLocal) {
    try {
      const [ev, aud] = await Promise.all([apiFetch("/api/admin/evidence"), apiFetch("/api/admin/audit")]);
      evList = ev.evidence || evList;
      audList = aud.audit_logs || audList;
    } catch { updateConnPill(false); }
  }
  main.innerHTML = `
    <div class="page-header">
      <div><h1 class="page-title">Forensic Evidence Vault (BSA 2023 Sec. 63) &amp; Audit Trail</h1><p class="page-sub">Tamper-evident SHA-256 chain of custody with Part A &amp; Part B JSON export.</p></div>
      <button class="btn btn-primary btn-sm" onclick="exportBsaCertificate()">Export BSA Sec. 63 JSON</button>
    </div>
    ${localBannerHtml()}
    <div class="card"><div class="card-title"><span>Evidence Vault (SHA-256)</span></div><table><thead><tr><th>ID</th><th>Incident</th><th>SHA-256 Hash</th><th>Status</th></tr></thead><tbody>${evList.map((x) => `<tr><td><code>${escapeHtml(x.id)}</code></td><td><code>${escapeHtml(x.incident_id)}</code></td><td><code>${escapeHtml(String(x.sha256_hash || "").slice(0, 22))}...</code></td><td><span class="badge badge-ok">${escapeHtml(x.bsa_sec63_status || "Ready")}</span></td></tr>`).join("") || '<tr><td colspan="4">Empty</td></tr>'}</tbody></table></div>
    <div class="card"><div class="card-title"><span>Immutable Hash-Chained Audit Log</span></div><table><thead><tr><th>Action</th><th>Actor</th><th>Detail</th><th>Entry Hash</th></tr></thead><tbody>${audList.slice(0, 20).map((x) => `<tr><td><code>${escapeHtml(x.action)}</code></td><td>${escapeHtml(x.actor_role)}</td><td>${escapeHtml(x.detail || "-")}</td><td><code>${escapeHtml(String(x.entry_hash || "").slice(0, 16))}...</code></td></tr>`).join("")}</tbody></table></div>
  `;
}

function togglePrivacyMask() { state.showPrivacyMask = !state.showPrivacyMask; render(); }

function setCamFilter(val) {
  state.camFilter = val;
  render();
  const inp = document.getElementById("cam-search-inp");
  if (inp) { inp.focus(); inp.setSelectionRange(val.length, val.length); }
}

function getAttachedStreams() {
  try { return JSON.parse(localStorage.getItem("mis_attached_cctv_streams") || "{}"); } catch { return {}; }
}

function saveAttachedStreams(map) {
  localStorage.setItem("mis_attached_cctv_streams", JSON.stringify(map));
}

function promptAttachStream(camId, camName) {
  const existing = getAttachedStreams()[camId] || "";
  const url = window.prompt(`Attach Authorized Live Stream URL for ${camName} (supports HLS .m3u8, MJPEG, MP4/WebM, or HTTPS embed URL):`, existing);
  if (url === null) return;
  const trimmed = url.trim();
  const map = getAttachedStreams();
  if (!trimmed) delete map[camId];
  else map[camId] = trimmed;
  saveAttachedStreams(map);
  render();
}

function detachCameraStream(camId) {
  const map = getAttachedStreams();
  delete map[camId];
  saveAttachedStreams(map);
  render();
}

function renderLiveStreamSlot(camId, url) {
  const safeId = escapeHtml(camId);
  const safeUrl = escapeHtml(url);
  if (url === "__LOCAL_WEBCAM__") {
    return `<video id="cctv-vid-${safeId}" autoplay playsinline muted style="width:100%;height:195px;object-fit:cover;display:block;background:#000;"></video>`;
  }
  const low = url.toLowerCase();
  if (low.includes(".m3u8") || low.includes(".mp4") || low.includes(".webm")) {
    return `<video id="cctv-vid-${safeId}" autoplay playsinline muted controls style="width:100%;height:195px;object-fit:cover;display:block;background:#000;"></video>`;
  }
  if (low.includes("mjpg") || low.includes("mjpeg") || low.endsWith(".jpg") || low.endsWith(".png")) {
    return `<img src="${safeUrl}" alt="Live street stream" style="width:100%;height:195px;object-fit:cover;display:block;" />`;
  }
  return `<iframe src="${safeUrl}" style="width:100%;height:195px;border:0;display:block;" allow="autoplay; fullscreen"></iframe>`;
}

function initAttachedHlsPlayers(cameras, streamMap) {
  state.cctvHlsInstances = [];
  cameras.forEach((c) => {
    const url = streamMap[c.id];
    if (!url || url === "__LOCAL_WEBCAM__") return;
    const vid = document.getElementById(`cctv-vid-${c.id}`);
    if (!vid) return;
    if (url.toLowerCase().includes(".m3u8")) {
      if (window.Hls && window.Hls.isSupported()) {
        const hls = new window.Hls({ enableWorker: true });
        hls.loadSource(url);
        hls.attachMedia(vid);
        state.cctvHlsInstances.push(hls);
      } else if (vid.canPlayType("application/vnd.apple.mpegurl")) {
        vid.src = url;
      }
    } else {
      vid.src = url;
    }
  });
}

async function attachLocalWebcamToCam(camId) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    window.alert("Browser webcam API is not available in this context.");
    return;
  }
  try {
    stopCctvWallLoop();
    const map = getAttachedStreams();
    map[camId] = "__LOCAL_WEBCAM__";
    saveAttachedStreams(map);
    state.focusCamId = camId;
    render();
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: false });
    state.cctvWebcamStream = stream;
    state.cctvWebcamCamId = camId;
    const vid = document.getElementById(`cctv-vid-${camId}`);
    if (vid) vid.srcObject = stream;
  } catch (err) {
    const map = getAttachedStreams();
    delete map[camId];
    saveAttachedStreams(map);
    window.alert("Could not start local webcam: " + (err && err.message ? err.message : "permission denied"));
    render();
  }
}

function startCctvWallLoop() {
  const canvases = Array.from(document.querySelectorAll(".cctv-sim-canvas"));
  if (!canvases.length) return;
  const startMs = performance.now();
  function drawFrame(now) {
    const t = (now - startMs) / 1000;
    const clockStr = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }) + " IST";
    canvases.forEach((cv, idx) => {
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const w = cv.width, h = cv.height;
      const limit = Number(cv.getAttribute("data-cam-limit") || 60);
      ctx.fillStyle = "#060e1f";
      ctx.fillRect(0, 0, w, h);
      // Perspective road trapezoid
      ctx.fillStyle = "#111e35";
      ctx.beginPath();
      ctx.moveTo(w * 0.34, 34);
      ctx.lineTo(w * 0.66, 34);
      ctx.lineTo(w * 0.96, h);
      ctx.lineTo(w * 0.04, h);
      ctx.closePath();
      ctx.fill();
      // Lane dividers
      ctx.strokeStyle = "rgba(148,163,184,0.45)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -(t * 28) % 16;
      [0.45, 0.55].forEach((rx) => {
        ctx.beginPath();
        ctx.moveTo(w * rx, 34);
        ctx.lineTo(w * (rx + (rx - 0.5) * 2.8), h);
        ctx.stroke();
      });
      ctx.setLineDash([]);
      // Animated vehicles with AI tracking boxes
      for (let v = 0; v < 3; v++) {
        const phase = (t * (0.22 + v * 0.07) + idx * 0.31 + v * 0.37) % 1;
        const y = 44 + phase * (h - 62);
        const laneOff = v === 0 ? -0.14 : (v === 1 ? 0.02 : 0.16);
        const spread = 0.25 + phase * 0.75;
        const x = w * 0.5 + laneOff * w * spread;
        const bw = 16 + phase * 26;
        const bh = 10 + phase * 16;
        const spd = Math.round(limit * (0.68 + ((idx + v) % 3) * 0.14));
        ctx.fillStyle = v === 2 ? "rgba(245,158,11,0.35)" : "rgba(56,189,248,0.3)";
        ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
        ctx.strokeStyle = v === 2 ? "#f59e0b" : "#38bdf8";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x - bw / 2 - 2, y - bh / 2 - 2, bw + 4, bh + 4);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "9px monospace";
        ctx.fillText(`VEH-${v + 1} ${spd}km/h`, x - bw / 2 - 2, y - bh / 2 - 5);
      }
      // Subtle scanline & live telemetry timestamp
      ctx.fillStyle = "rgba(56,189,248,0.75)";
      ctx.font = "10px monospace";
      ctx.fillText(`TELEMETRY HUD | ${clockStr} | 24 FPS SIM`, 10, h - 26);
    });
    state.cctvRaf = requestAnimationFrame(drawFrame);
  }
  state.cctvRaf = requestAnimationFrame(drawFrame);
}

async function registerCameraNode(ev) {
  ev.preventDefault();
  const payload = {
    name: document.getElementById("cam-name").value.trim(),
    city: document.getElementById("cam-city").value.trim(),
    lat: 28.57 + (Math.random() * 0.04 - 0.02),
    lon: 77.33 + (Math.random() * 0.04 - 0.02),
    rtsp_endpoint: document.getElementById("cam-rtsp").value.trim(),
    legal_auth_ref: document.getElementById("cam-ref").value.trim(),
    sensor_type: "rgb_cctv",
    privacy_mask_zones: ["residential_window_mask"],
  };
  if (!isLocalMode()) {
    try { await apiFetch("/api/admin/cameras", { method: "POST", body: JSON.stringify(payload) }); render(); return; } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  demo.cameras.unshift(Object.assign({ id: `cam_${Date.now().toString().slice(-5)}`, adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" }, payload));
  demo.audit_logs.unshift({ action: "CAMERA_NODE_REGISTERED", actor_role: (state.user && state.user.role) || "national_commander", detail: `${payload.name} (${payload.legal_auth_ref})`, entry_hash: await computeSha256Hex(JSON.stringify(payload)) });
  saveDemoState(demo);
  render();
}

async function ingestSensorCue(ev) {
  ev.preventDefault();
  const payload = {
    node_id: "sen_01",
    sensor_type: document.getElementById("sen-type").value,
    observed_signal: document.getElementById("sen-sig").value.trim(),
    ai_triage_score: 0.92,
    severity: "critical",
    lat: 31.6042,
    lon: 74.5729,
    city: document.getElementById("sen-city").value.trim(),
  };
  if (!isLocalMode()) {
    try { await apiFetch("/api/admin/sensors/ingest", { method: "POST", body: JSON.stringify(payload) }); switchTab("incidents"); return; } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  const id = `inc_sen_${Date.now().toString().slice(-5)}`;
  const hash = await computeSha256Hex(JSON.stringify(payload));
  demo.incidents.unshift({ id, title: `Sensor Cue: ${payload.sensor_type.toUpperCase()}`, city: payload.city, lat: payload.lat, lon: payload.lon, category_code: "CHECKPOINT_ANOMALY", observed_sensor_cue: payload.observed_signal, ai_triage_score: payload.ai_triage_score, verification_status: "pending_human_verification", public_approved: false, severity: "critical", evidence_sha256: hash });
  saveDemoState(demo);
  switchTab("incidents");
}

async function injectSyntheticIncident(ev) {
  ev.preventDefault();
  const payload = {
    source_type: "camera_cv",
    category_code: document.getElementById("inc-cat").value,
    title: document.getElementById("inc-title").value.trim(),
    city: document.getElementById("inc-city").value.trim(),
    lat: 28.58,
    lon: 77.34,
    observed_sensor_cue: document.getElementById("inc-cue").value.trim(),
    ai_triage_score: 0.88,
    severity: "high",
    evidence_summary: "Synthetic test cue for human verification desk",
  };
  if (!isLocalMode()) {
    try { await apiFetch("/api/admin/incidents", { method: "POST", body: JSON.stringify(payload) }); render(); return; } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  const id = `inc_syn_${Date.now().toString().slice(-5)}`;
  const hash = await computeSha256Hex(`${id}:${payload.title}:${payload.observed_sensor_cue}`);
  demo.incidents.unshift(Object.assign({ id, verification_status: "pending_human_verification", public_approved: false, evidence_sha256: hash }, payload));
  saveDemoState(demo);
  render();
}

async function toggleLayer(key, enabled) {
  if (!isLocalMode()) {
    try { await apiFetch(`/api/admin/public-controls/${key}`, { method: "PUT", body: JSON.stringify({ enabled }) }); render(); return; } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  const item = demo.controls.find((c) => c.layer_key === key && !c.locked_private);
  if (item) {
    item.enabled = enabled;
    demo.audit_logs.unshift({ action: "PUBLIC_LAYER_TOGGLED", actor_role: (state.user && state.user.role) || "national_commander", detail: `${key} -> ${enabled ? "visible" : "hidden"}`, entry_hash: await computeSha256Hex(`${key}:${enabled}:${Date.now()}`) });
    saveDemoState(demo);
  }
  render();
}

async function publishAdvisory(ev) {
  ev.preventDefault();
  const payload = {
    city: document.getElementById("adv-city").value.trim(),
    title: document.getElementById("adv-title").value.trim(),
    body: document.getElementById("adv-body").value.trim(),
    advisory_type: "official_advisory",
    severity: "advisory",
  };
  if (!isLocalMode()) {
    try { await apiFetch("/api/admin/advisories", { method: "POST", body: JSON.stringify(payload) }); render(); return; } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  demo.advisories.unshift(Object.assign({ id: `adv_${Date.now().toString().slice(-5)}`, created_at: new Date().toLocaleString() }, payload));
  demo.audit_logs.unshift({ action: "ADVISORY_PUBLISHED", actor_role: (state.user && state.user.role) || "national_commander", detail: payload.title, entry_hash: await computeSha256Hex(JSON.stringify(payload)) });
  saveDemoState(demo);
  render();
}

async function verifyIncident(id, decision) {
  if (!isLocalMode()) {
    try {
      await apiFetch(`/api/admin/incidents/${id}/verify`, { method: "POST", body: JSON.stringify({ decision, note: "Verified by operator", approve_public: decision === "verify" }) });
      render();
      return;
    } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  const inc = demo.incidents.find((i) => i.id === id);
  if (inc) {
    inc.verification_status = decision === "verify" ? "verified" : "dismissed";
    inc.public_approved = decision === "verify";
    if (decision === "verify") demo.evidence.unshift({ id: `ev_${Date.now().toString().slice(-5)}`, incident_id: inc.id, sha256_hash: inc.evidence_sha256, bsa_sec63_status: "Part A + Part B Ready", created_at: new Date().toLocaleString() });
    demo.audit_logs.unshift({ action: decision === "verify" ? "INCIDENT_VERIFIED" : "INCIDENT_DISMISSED", actor_role: (state.user && state.user.role) || "national_commander", detail: inc.title, entry_hash: await computeSha256Hex(`${id}:${decision}:${Date.now()}`) });
    saveDemoState(demo);
  }
  render();
}

async function dispatchUnit(ev) {
  ev.preventDefault();
  const payload = {
    incident_id: document.getElementById("dsp-inc").value,
    unit_callsign: document.getElementById("dsp-call").value.trim(),
    unit_type: document.getElementById("dsp-type").value,
    notes: "Dispatched from Command Console",
  };
  if (!isLocalMode()) {
    try { await apiFetch("/api/admin/dispatch", { method: "POST", body: JSON.stringify(payload) }); render(); return; } catch { updateConnPill(false); }
  }
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  demo.dispatches.unshift(Object.assign({ id: `dsp_${Date.now().toString().slice(-5)}`, status: "dispatched", updated_at: new Date().toLocaleString() }, payload));
  demo.audit_logs.unshift({ action: "UNIT_DISPATCHED", actor_role: (state.user && state.user.role) || "national_commander", detail: `${payload.unit_callsign} -> ${payload.incident_id}`, entry_hash: await computeSha256Hex(JSON.stringify(payload)) });
  saveDemoState(demo);
  render();
}

function exportBsaCertificate() {
  const activeUser = (state.user && state.user.role !== "citizen") ? state.user : { id: "preview_cmd", full_name: "Duty Commander (Preview)", role: "national_commander", jurisdiction: "All India", local_only: true };
  const demo = getDemoState();
  const payload = {
    standard: "Bharatiya Sakshya Adhiniyam (BSA) 2023 Section 63",
    exported_at: new Date().toISOString(),
    custodian: state.user ? state.user.full_name : "Command Operator",
    evidence_records: demo.evidence,
    audit_chain_head: demo.audit_logs.slice(0, 10),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bsa-2023-sec63-evidence-export.json";
  a.click();
}

async function runDrishtiDelegatedAnalysis() {
  const out = document.getElementById("drishti-run-out");
  if (!out) return;
  out.textContent = "Dispatching authenticated request to Drishti AI...";
  try {
    const res = await apiFetch("/api/admin/drishti/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scenario: document.getElementById("drishti-scenario").value,
        condition: document.getElementById("drishti-cond").value,
        city: document.getElementById("drishti-city").value || "Noida",
      }),
    });
    out.textContent = JSON.stringify(res, null, 2);
  } catch (e) {
    out.textContent = "Error: " + e.message + " (Sign in as command operator to invoke live API)";
  }
}

function render() {
  destroyMap();
  renderNav();
  const authBtn = document.getElementById("btn-auth-modal");
  if (authBtn) authBtn.textContent = (state.user && state.token) ? `${state.user.full_name.split(" ")[0]} (Account)` : "Sign In (PIN)";
  if (state.portal === "citizen") renderCitizen();
  else renderAdmin();
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
updateClock();
checkApiHealth().finally(() => render());
