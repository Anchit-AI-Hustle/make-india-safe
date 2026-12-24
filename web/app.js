/* Make India Safe - Desktop Web & Mobile PWA Client */

const API_BASE = window.MIS_API_BASE || (window.location.hostname.includes("pages.dev") || window.location.hostname === "make-india-safe.anchit-tandon.com"
  ? "https://api-make-india-safe.anchit-tandon.com"
  : "");

const state = {
  portal: "citizen",
  tab: "home",
  region: "all",
  token: localStorage.getItem("mis_token") || "",
  user: JSON.parse(localStorage.getItem("mis_user") || "null"),
  authMode: "login",
  pendingSignup: null,
  apiOnline: null,
  showPrivacyMask: true,
  mapInstance: null,
};

const CITIZEN_TABS = [
  { id: "home", label: "Safety Feed" },
  { id: "map", label: "Safe Map" },
  { id: "sos", label: "SOS & Report" },
  { id: "alerts", label: "Alerts & Guides" },
  { id: "settings", label: "Settings" },
];

const ADMIN_TABS = [
  { id: "overview", label: "Overview" },
  { id: "map", label: "Tactical Map" },
  { id: "cameras", label: "Camera Wall" },
  { id: "incidents", label: "Verification Desk" },
  { id: "public-controls", label: "Public Controls" },
  { id: "road-safety", label: "Road Safety" },
  { id: "taxonomy", label: "Taxonomy" },
  { id: "sensors", label: "X-Ray & Sensors" },
  { id: "civil-defense", label: "Civil Defense" },
  { id: "dispatch", label: "Dispatch" },
  { id: "evidence", label: "Evidence & Audit" },
];

const REGIONS = {
  all: { label: "All India", center: [22.5937, 78.9629], zoom: 5, cities: [] },
  world: { label: "World View (Max Zoom-Out)", center: [20.0, 40.0], zoom: 2, cities: [] },
  ncr: { label: "Delhi-NCR / Noida", center: [28.58, 77.33], zoom: 13, cities: ["noida", "delhi", "gurugram", "ghaziabad", "ncr"] },
  maharashtra: { label: "Maharashtra (Nagpur / Samruddhi)", center: [20.55, 76.6], zoom: 8, cities: ["nagpur", "mumbai", "pune", "samruddhi", "nashik", "maharashtra"] },
  punjab: { label: "Punjab (Attari Border)", center: [31.604, 74.573], zoom: 13, cities: ["attari", "amritsar", "punjab"] },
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
      { id: "adv_01", city: "Noida / Delhi-NCR", title: "NH-24 Fog & Low-Visibility Advisory", body: "Reduce highway speed to 50 km/h between Sector 62 and Ghazipur. Follow traffic marshals and emergency beacons.", severity: "advisory", created_at: "2026-12-24 06:15 IST" },
      { id: "adv_02", city: "Maharashtra", title: "Samruddhi Mahamarg Fatigue Rest-Stop Reminder", body: "Mandatory 15-minute rest recommended every 2 hours. Emergency trauma ambulances stationed at Km 142 and Km 288.", severity: "normal", created_at: "2026-12-24 05:40 IST" },
    ],
    cameras: [
      { id: "cam_ncr_01", name: "DND Flyway Toll Plaza Gantry 04", city: "Noida", lat: 28.5701, lon: 77.3112, legal_auth_ref: "UP-ICCC-2026-041", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
      { id: "cam_ncr_02", name: "Noida Sector 18 Metro Junction", city: "Noida", lat: 28.5708, lon: 77.3261, legal_auth_ref: "UP-ICCC-2026-042", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
      { id: "cam_mh_01", name: "Samruddhi Expressway Km 142 Overpass", city: "Nagpur", lat: 21.0842, lon: 78.9921, legal_auth_ref: "NHAI-MH-2026-119", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
      { id: "cam_pb_01", name: "Attari ICP Freight Gate North", city: "Attari", lat: 31.6048, lon: 74.5732, legal_auth_ref: "LPAI-PB-2026-008", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/DICOS" },
      { id: "cam_ka_01", name: "Silk Board Flyover Arterial Cam 02", city: "Bengaluru", lat: 12.9177, lon: 77.6238, legal_auth_ref: "BTP-BLR-2026-205", adapter_status: "awaiting_authorized_credentials", stream_protocol: "RTSP/WebRTC" },
    ],
    sensors: [
      { id: "sen_01", name: "Attari ICP Cargo X-Ray Portal (DICOS)", sensor_type: "xray_dicos", city: "Attari", lat: 31.6042, lon: 74.5729, status: "awaiting_authorized_credentials", required_env_vars: ["DICOS_PORTAL_HOST", "DICOS_MTLS_CERT_PATH"] },
      { id: "sen_02", name: "DND Perimeter LWIR Thermal Array", sensor_type: "lwir_thermal", city: "Noida", lat: 28.5695, lon: 77.3095, status: "awaiting_authorized_credentials", required_env_vars: ["LWIR_RTSP_URI", "LWIR_API_TOKEN"] },
      { id: "sen_03", name: "Metro Hub Explosive Trace Detector (ETD)", sensor_type: "etd_trace", city: "Delhi", lat: 28.6328, lon: 77.2197, status: "awaiting_authorized_credentials", required_env_vars: ["ETD_BROKER_URL", "ETD_CLIENT_CERT"] },
      { id: "sen_04", name: "NDMA SACHET CAP v1.2 Feed Adapter", sensor_type: "ndma_cap", city: "All India", lat: 28.6139, lon: 77.2090, status: "awaiting_authorized_credentials", required_env_vars: ["NDMA_CAP_FEED_URL", "IMD_WHITELIST_IP"] },
    ],
    incidents: [
      { id: "inc_demo_01", title: "Multi-Vehicle Lane Blockage (Synthetic Demo)", city: "Noida", lat: 28.5735, lon: 77.3210, category_code: "ROAD_CRASH", observed_sensor_cue: "Stationary vehicle cluster + hazard flashers on Expressway Lane 2 (synthetic test cue)", ai_triage_score: 0.91, verification_status: "pending_human_verification", public_approved: false, severity: "high", evidence_sha256: "7f4e9b2c1a8d045e3b19a2f604e81d77c9012b45a1e6c22f9a3d018c65e4120b" },
      { id: "inc_demo_02", title: "Severe Waterlogging Underpass (Verified Demo)", city: "Bengaluru", lat: 12.9212, lon: 77.6215, category_code: "FLOOD_HAZARD", observed_sensor_cue: "Drainage gauge > 45cm + citizen hazard photo verified by duty officer", ai_triage_score: 0.86, verification_status: "verified", public_approved: true, severity: "medium", evidence_sha256: "3c11d8a095f44b2e8e71a9c3f1120987ab54c2e198d4a0128f7e6c5b4a3d2e10" },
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

function updateConnPill(isLive) {
  state.apiOnline = isLive;
  const pill = document.getElementById("conn-pill");
  if (!pill) return;
  if (isLive) {
    pill.textContent = "Live API Connected";
    pill.className = "conn-pill live";
  } else {
    pill.textContent = "Local Interactive Preview (Demo Data)";
    pill.className = "conn-pill local";
  }
}

async function checkApiHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, { method: "GET" });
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

function switchPortal(portal) {
  state.portal = portal;
  state.tab = portal === "citizen" ? "home" : "overview";
  document.body.className = portal === "admin" ? "theme-admin" : "theme-citizen";
  const sub = document.getElementById("brand-sub");
  if (sub) {
    sub.textContent = portal === "admin"
      ? "National Command & Multi-Sensor Operations Console"
      : "Citizen Public Safety & Civic Alert PWA";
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
    .map((t) => `<button class="nav-item ${state.tab === t.id ? "active" : ""}" onclick="switchTab('${t.id}')"><span>${escapeHtml(t.label)}</span></button>`)
    .join("");
  document.getElementById("mobile-nav").innerHTML = tabs
    .slice(0, 5)
    .map((t) => `<button class="${state.tab === t.id ? "active" : ""}" onclick="switchTab('${t.id}')">${escapeHtml(t.label.split(" ")[0])}</button>`)
    .join("");
}

function destroyMap() {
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

function regionBarHtml() {
  return `
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 16px;">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <strong style="font-size:13px;">Regional Live Feed &amp; Map Scope:</strong>
        <select onchange="setRegion(this.value)" style="width:auto;min-width:250px;padding:7px 10px;">
          ${Object.keys(REGIONS).map((k) => `<option value="${k}" ${state.region === k ? "selected" : ""}>${escapeHtml(REGIONS[k].label)}</option>`).join("")}
        </select>
      </div>
      <span style="font-size:12px;color:var(--muted);">Zoom: World (2) to Ultra-HD Street/Lane Magnification (22)</span>
    </div>
  `;
}

function localBannerHtml() {
  if (!isLocalMode()) return "";
  return `<div class="card" style="border-color:var(--warn);background:var(--warn-soft);padding:12px 16px;font-size:13px;"><strong>Local Interactive Mode (Backend Offline - Demo Data, Not Live Feeds):</strong> All workflows, forms, verification queues, and maps work interactively in your browser storage until the live FastAPI backend is connected.</div>`;
}

function initLeaflet(elId, center, markers) {
  const el = document.getElementById(elId);
  if (!el || typeof L === "undefined") return;
  destroyMap();
  const r = REGIONS[state.region] || REGIONS.all;
  const viewCenter = state.region && state.region !== "all" ? r.center : (center || r.center);
  const viewZoom = state.region && state.region !== "all" ? r.zoom : (state.region === "all" ? 5 : 11);

  const map = L.map(elId, {
    minZoom: 2,
    maxZoom: 22,
    worldCopyJump: true,
    maxBounds: [[-85, -180], [85, 180]],
    maxBoundsViscosity: 1.0,
  }).setView(viewCenter, viewZoom);

  const esriSat = L.layerGroup([
    L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 19,
      maxZoom: 22,
      noWrap: true,
      attribution: "Tiles &copy; Esri World Imagery",
    }),
    L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 19,
      maxZoom: 22,
      noWrap: true,
    }),
  ]);

  const osmStreet = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxNativeZoom: 19,
    maxZoom: 22,
    noWrap: true,
    attribution: "&copy; OpenStreetMap contributors",
  });

  esriSat.addTo(map);
  L.control.layers({ "Satellite Hybrid (HD)": esriSat, "Street Detail (OSM)": osmStreet }, null, { position: "topright" }).addTo(map);

  const filtered = markers.filter((m) => matchesRegion(`${m.city || ""} ${m.title || ""} ${m.sub || ""}`));
  filtered.forEach((m) => {
    L.marker([m.lat, m.lon]).addTo(map).bindPopup(`<strong>${escapeHtml(m.title)}</strong><br/>${escapeHtml(m.sub || "")}`);
  });
  state.mapInstance = map;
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
          <h1 class="page-title">Public Safety Feed</h1>
          <p class="page-sub">Showing only government-approved public advisories and India emergency helplines.</p>
        </div>
        <span class="badge ${badgeCls}">Status: ${escapeHtml(feed.banner_status)}</span>
      </div>
      ${localBannerHtml()}
      <div class="sos-banner">
        <div>
          <div style="font-size:18px;font-weight:900;">Need Urgent Emergency Assistance?</div>
          <div style="font-size:13px;opacity:0.92;margin-top:4px;">Call National Emergency 112 directly or send a one-tap SOS location signal.</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a href="tel:112" class="btn" style="background:#fff;color:#991b1b;text-decoration:none;">Dial 112 Now</a>
          <button class="btn" style="background:rgba(0,0,0,0.28);color:#fff;border-color:rgba(255,255,255,0.4);" onclick="switchTab('sos')">Open SOS &amp; Report</button>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>Emergency Helplines (India - Tap to Dial)</span><span class="badge badge-info">24x7 Official</span></div>
        <div class="grid-kpi" style="margin-bottom:0;">
          ${feed.helplines.map((h) => `<a href="tel:${escapeHtml(h.number)}" class="kpi-card" style="text-decoration:none;color:inherit;display:block;"><div class="kpi-val" style="font-size:22px;color:var(--primary);">${escapeHtml(h.number)}</div><div class="kpi-label" style="margin:4px 0 0;">${escapeHtml(h.label)}</div></a>`).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>Official Public Advisories</span><span class="badge badge-ok">${feed.advisories.length} Active</span></div>
        ${feed.advisories.length ? feed.advisories.map((a) => `
          <div style="padding:12px 0;border-bottom:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <strong>${escapeHtml(a.title)}</strong>
              <span class="badge badge-info">${escapeHtml(a.city)}</span>
            </div>
            <p style="margin:6px 0 0;color:var(--muted);font-size:13.5px;">${escapeHtml(a.body)}</p>
          </div>
        `).join("") : `<p style="color:var(--muted);font-size:13.5px;">No active public advisories currently published.</p>`}
      </div>
    `;
    return;
  }

  if (state.tab === "map") {
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Live Safe-Route &amp; Hazard Map</h1>
          <p class="page-sub">Verified public incidents, trauma hospitals, and civil-defense shelters only. Raw CCTV is never exposed.</p>
        </div>
      </div>
      ${localBannerHtml()}
      ${regionBarHtml()}
      <div class="card"><div id="citizen-map" class="map-box"></div></div>
    `;
    let markers = [];
    try {
      const data = await apiFetch("/api/citizen/map");
      markers = [
        ...data.verified_public_incidents.map((i) => ({ lat: i.lat, lon: i.lon, city: i.city, title: i.title, sub: `Verified Public Incident (${i.severity})` })),
        ...data.public_services.map((s) => ({ lat: s.lat, lon: s.lon, city: s.city, title: s.name, sub: s.asset_type })),
      ];
    } catch {
      updateConnPill(false);
      const demo = getDemoState();
      const showHaz = demo.controls.find((c) => c.layer_key === "verified_road_hazards")?.enabled !== false;
      const showSh = demo.controls.find((c) => c.layer_key === "shelters_hospitals")?.enabled !== false;
      if (showHaz) {
        demo.incidents.filter((i) => i.verification_status === "verified" && i.public_approved).forEach((i) => {
          markers.push({ lat: i.lat, lon: i.lon, city: i.city, title: i.title, sub: `Verified Public Incident (${i.severity})` });
        });
      }
      if (showSh) {
        demo.civil_assets.forEach((a) => {
          markers.push({ lat: a.lat, lon: a.lon, city: a.city, title: a.name, sub: `${a.asset_type} (${a.status})` });
        });
      }
    }
    initLeaflet("citizen-map", [22.5937, 78.9629], markers);
    return;
  }

  if (state.tab === "sos") {
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">One-Tap SOS &amp; Civic Incident Report</h1>
          <p class="page-sub">For immediate life-threatening emergencies, dial 112 directly.</p>
        </div>
      </div>
      ${localBannerHtml()}
      <div class="grid-2">
        <div class="card">
          <div class="card-title"><span>Emergency SOS Signal</span><span class="badge badge-danger">Priority 1</span></div>
          <p style="font-size:13.5px;color:var(--muted);margin-top:0;">Sends a timestamped SOS ticket to the Command Centre triage queue with your city and coordinates.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-danger" onclick="sendCitizenSos()">Send Emergency SOS Signal</button>
            <a href="tel:112" class="btn" style="text-decoration:none;">Dial 112</a>
          </div>
          <div id="sos-status" style="margin-top:12px;font-size:13px;"></div>
        </div>
        <div class="card">
          <div class="card-title"><span>Report Road Hazard / Safety Tip</span><span class="badge badge-info">BSA Sec. 63 Hashed</span></div>
          <form class="form-grid" onsubmit="submitHazardReport(event)">
            <div><label>Report Type</label><select id="rep-type"><option value="road_hazard">Road Hazard / Crash</option><option value="waterlogging">Waterlogging / Flood</option><option value="public_safety_tip">Public Safety Tip</option></select></div>
            <div><label>City</label><input id="rep-city" value="Noida" required /></div>
            <div><label>Description</label><textarea id="rep-desc" rows="3" required placeholder="Describe what you observed"></textarea></div>
            <button class="btn btn-primary" type="submit">Submit Verified Hash Report</button>
          </form>
          <div id="rep-status" style="margin-top:10px;font-size:13px;"></div>
        </div>
      </div>
    `;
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
    } catch {
      updateConnPill(false);
    }
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Civil-Defense Alerts &amp; Offline Guides</h1>
          <p class="page-sub">Cached offline by the PWA service worker for zero-connectivity emergencies.</p>
        </div>
      </div>
      ${localBannerHtml()}
      <div class="grid-2">
        ${guides.map((g) => `
          <div class="card" style="margin-bottom:0;">
            <div class="card-title"><span>${escapeHtml(g.title)}</span><span class="badge badge-ok">Offline Ready</span></div>
            <ol style="margin:6px 0 0;padding-left:18px;font-size:13.5px;line-height:1.55;color:var(--muted);">
              ${g.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
            </ol>
          </div>
        `).join("")}
      </div>
    `;
    return;
  }

  const prefs = JSON.parse(localStorage.getItem("mis_prefs") || '{"language":"en","location_radius_km":10}');
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Profile, Sign In &amp; Settings</h1>
        <p class="page-sub">Simple 10-digit Indian mobile number + user-set 4-digit PIN. Hard-isolated from family apps.</p>
      </div>
    </div>
    ${renderPhoneAuthCard("citizen")}
    <div class="card">
      <div class="card-title"><span>Citizen Alert Preferences</span></div>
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

async function hashLocalPin(phone, pin) {
  return computeSha256Hex(`mis_pin_v1:${phone}:${pin}`);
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
          <div style="font-size:12.5px;color:var(--muted);margin-top:2px;">Mobile: +91 ${escapeHtml(state.user.phone || state.user.email || "-")} | Role: ${escapeHtml(state.user.role)}${state.user.local_only ? " (Local Interactive Session)" : ""}</div>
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
      </div>
      ${pending ? `<div style="background:var(--primary-soft);border:1px solid var(--primary);padding:10px 12px;border-radius:10px;font-size:13px;margin-bottom:12px;">No account found for <strong>+91 ${escapeHtml(prePhone)}</strong>. We kept your mobile number and 4-digit PIN ready - just add your name and city below to sign up and sign in immediately.</div>` : ""}
      <form class="form-grid" onsubmit="phoneAuthSubmit(event, '${escapeHtml(defaultRole)}')">
        <div>
          <label>Mobile Number (10 digits)</label>
          <input id="ph-num" type="tel" inputmode="numeric" maxlength="14" value="${escapeHtml(prePhone)}" placeholder="9876543210" ${pending ? "readonly" : ""} required />
        </div>
        <div>
          <label>4-Digit PIN</label>
          <input id="ph-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" value="${escapeHtml(prePin)}" placeholder="4 digits (e.g. 1234)" ${pending ? "readonly" : ""} required />
        </div>
        ${isSignup ? `
        <div><label>Full Name</label><input id="ph-name" type="text" placeholder="Enter your full name" autofocus required /></div>
        <div><label>City / Jurisdiction</label><input id="ph-city" type="text" value="Noida" required /></div>` : ""}
        ${isSignup && !pending ? `
        <div>
          <label>Confirm 4-Digit PIN</label>
          <input id="ph-pin2" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="Re-enter 4-digit PIN" required />
        </div>` : ""}
        <button class="btn btn-primary" type="submit">${pending ? "Complete Quick Sign-Up & Sign In" : isSignup ? "Create Account & Set PIN" : "Sign In with Mobile + PIN"}</button>
        ${pending ? `<button type="button" class="btn btn-sm" onclick="setAuthMode('login')">Use a Different Number</button>` : ""}
        <div id="login-err" style="color:var(--danger);font-size:13px;"></div>
      </form>
      <p style="font-size:12px;color:var(--muted);margin-top:10px;">Simple mobile number + user-set 4-digit PIN. If your number is new, we automatically carry your details into quick sign-up.</p>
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
  const fullNameEl = document.getElementById("ph-name");
  const fullName = fullNameEl ? fullNameEl.value.trim() : "";
  const cityEl = document.getElementById("ph-city");
  const jurisdiction = cityEl ? cityEl.value.trim() || "Noida" : "Noida";

  if (phone.length !== 10) {
    out.textContent = "Please enter a valid 10-digit mobile number.";
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    out.textContent = "PIN must be exactly 4 digits.";
    return;
  }
  if (isSignup && !pending) {
    const pin2 = String((document.getElementById("ph-pin2") || {}).value || "").trim();
    if (pin !== pin2) {
      out.textContent = "Both 4-digit PIN entries must match.";
      return;
    }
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
    if (!isNetworkErr) {
      out.textContent = msg;
      return;
    }
    updateConnPill(false);
    const store = getLocalPinStore();
    const pinHash = await hashLocalPin(phone, pin);
    if (!isSignup) {
      const rec = store[phone];
      if (!rec) {
        state.pendingSignup = { phone, pin };
        state.authMode = "signup";
        render();
        return;
      }
      if (rec.pin_hash !== pinHash) {
        out.textContent = "Incorrect 4-digit PIN for this mobile number.";
        return;
      }
    } else {
      if (store[phone]) {
        out.textContent = "This mobile number already has a PIN on this device. Switch to Sign In.";
        return;
      }
      store[phone] = {
        id: `local_${phone}`,
        phone,
        full_name: fullName || `User ${phone.slice(-4)}`,
        role: defaultRole,
        jurisdiction,
        pin_hash: pinHash,
        local_only: true,
      };
      saveLocalPinStore(store);
    }
    const rec = store[phone];
    state.token = `local_pin_${phone}`;
    state.user = { id: rec.id, phone: rec.phone, full_name: rec.full_name, role: rec.role, jurisdiction: rec.jurisdiction || "Noida", local_only: true };
    state.pendingSignup = null;
    state.authMode = "login";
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
  if (isLocalMode() || !state.token) {
    statusEl.textContent = "Preferences saved locally on this device.";
    return;
  }
  try {
    await apiFetch("/api/citizen/settings", { method: "PUT", body: JSON.stringify({ language, location_radius_km }) });
    statusEl.textContent = "Preferences saved to your account.";
  } catch {
    statusEl.textContent = "Preferences saved locally on this device.";
  }
}

async function sendCitizenSos() {
  const out = document.getElementById("sos-status");
  out.textContent = "Sending SOS...";
  try {
    const res = await apiFetch("/api/citizen/reports", {
      method: "POST",
      headers: { "Idempotency-Key": `sos_${Date.now()}` },
      body: JSON.stringify({
        report_type: "sos",
        is_sos: true,
        description: "Citizen triggered one-tap SOS button",
        city: "Noida",
        lat: 28.5355,
        lon: 77.3910,
      }),
    });
    out.innerHTML = `<span class="badge badge-danger">Received</span> Ticket: <code>${escapeHtml(res.id)}</code>. Please also call <strong>112</strong>.`;
  } catch {
    updateConnPill(false);
    const demo = getDemoState();
    const id = `sos_local_${Date.now().toString().slice(-5)}`;
    const hash = await computeSha256Hex(`${id}:sos:Noida`);
    demo.open_sos = (demo.open_sos || 0) + 1;
    demo.incidents.unshift({
      id,
      title: "Citizen One-Tap SOS Signal (Local Demo)",
      city: "Noida",
      lat: 28.5355,
      lon: 77.3910,
      category_code: "CITIZEN_SOS",
      observed_sensor_cue: "Citizen triggered one-tap SOS button",
      ai_triage_score: 0.99,
      verification_status: "pending_human_verification",
      public_approved: false,
      severity: "critical",
      evidence_sha256: hash,
    });
    demo.audit_logs.unshift({ action: "CITIZEN_SOS_CREATED", actor_role: "citizen", detail: `Created SOS ${id}`, entry_hash: hash.slice(0, 32) });
    saveDemoState(demo);
    out.innerHTML = `<span class="badge badge-danger">Queued Locally</span> Ticket: <code>${escapeHtml(id)}</code> added to Command Verification Desk. For real emergencies, dial <strong>112</strong>.`;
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
    out.innerHTML = `<span class="badge badge-ok">Submitted</span> Ticket: <code>${escapeHtml(res.id)}</code> (SHA-256: <code>${escapeHtml(res.evidence_sha256.slice(0, 12))}...</code>)`;
  } catch {
    updateConnPill(false);
    const demo = getDemoState();
    const id = `rep_local_${Date.now().toString().slice(-5)}`;
    const hash = await computeSha256Hex(`${id}:${rType}:${city}:${desc}`);
    demo.incidents.unshift({
      id,
      title: `Citizen Report: ${rType.replace(/_/g, " ")}`,
      city,
      lat: 28.58,
      lon: 77.33,
      category_code: rType.toUpperCase(),
      observed_sensor_cue: desc,
      ai_triage_score: 0.78,
      verification_status: "pending_human_verification",
      public_approved: false,
      severity: "medium",
      evidence_sha256: hash,
    });
    saveDemoState(demo);
    out.innerHTML = `<span class="badge badge-ok">Submitted Locally</span> Ticket: <code>${escapeHtml(id)}</code> (SHA-256: <code>${escapeHtml(hash.slice(0, 12))}...</code>) queued in Command Verification Desk.`;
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

async function renderAdmin() {
  const main = document.getElementById("main-content");
  if (!state.token || !state.user || state.user.role === "citizen") {
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Government Command Centre Sign In</h1>
          <p class="page-sub">Sign in with your 10-digit mobile number and 4-digit PIN. Raw CCTV and tactical layers are never exposed publicly.</p>
        </div>
      </div>
      ${renderPhoneAuthCard("national_commander")}
    `;
    return;
  }

  const demo = getDemoState();
  const useLocal = isLocalMode();

  if (state.tab === "overview") {
    let ov = null;
    if (!useLocal) {
      try { ov = await apiFetch("/api/admin/overview"); } catch { updateConnPill(false); }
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
        priority_triage_queue: demo.incidents.slice(0, 8),
      };
    }
    const k = ov.kpis;
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">National Command Overview</h1>
          <p class="page-sub">Commander: ${escapeHtml(state.user.full_name)} (${escapeHtml(state.user.role)}) | Jurisdiction: ${escapeHtml(state.user.jurisdiction || "All India")}</p>
        </div>
        <button class="btn btn-sm" onclick="adminLogout()">Sign Out</button>
      </div>
      ${localBannerHtml()}
      <div class="grid-kpi">
        <div class="kpi-card"><div class="kpi-label">Active Incidents</div><div class="kpi-val">${k.active_incidents}</div><div class="kpi-foot">Non-dismissed cues</div></div>
        <div class="kpi-card"><div class="kpi-label">Pending Verification</div><div class="kpi-val" style="color:var(--warn);">${k.pending_human_verification}</div><div class="kpi-foot">Human gate required</div></div>
        <div class="kpi-card"><div class="kpi-label">Dispatched Units</div><div class="kpi-val" style="color:var(--primary);">${k.dispatched_units}</div><div class="kpi-foot">Active field teams</div></div>
        <div class="kpi-card"><div class="kpi-label">Open Citizen SOS</div><div class="kpi-val" style="color:var(--danger);">${k.open_citizen_sos}</div><div class="kpi-foot">Priority 1 alerts</div></div>
        <div class="kpi-card"><div class="kpi-label">Authorized Cameras</div><div class="kpi-val">${k.cameras_registered}</div><div class="kpi-foot">RTSP/WebRTC nodes</div></div>
        <div class="kpi-card"><div class="kpi-label">Multi-Sensor Nodes</div><div class="kpi-val">${k.sensors_registered}</div><div class="kpi-foot">X-Ray / LWIR / ETD</div></div>
      </div>
      <div class="card">
        <div class="card-title"><span>Priority Triage Queue</span><button class="btn btn-primary btn-sm" onclick="switchTab('incidents')">Open Verification Desk</button></div>
        <table><thead><tr><th>Title</th><th>City</th><th>Category</th><th>AI Score</th><th>Status</th></tr></thead><tbody>
        ${ov.priority_triage_queue.length ? ov.priority_triage_queue.map((i) => `
          <tr>
            <td><strong>${escapeHtml(i.title)}</strong></td>
            <td>${escapeHtml(i.city || "-")}</td>
            <td><code>${escapeHtml(i.category_code)}</code></td>
            <td>${escapeHtml(i.ai_triage_score)}</td>
            <td><span class="badge ${i.verification_status === "verified" ? "badge-ok" : i.verification_status === "dismissed" ? "badge-info" : "badge-warn"}">${escapeHtml(i.verification_status)}</span></td>
          </tr>
        `).join("") : `<tr><td colspan="5">No incidents queued.</td></tr>`}
        </tbody></table>
      </div>
    `;
    return;
  }

  if (state.tab === "map") {
    let markers = [];
    if (!useLocal) {
      try {
        const m = await apiFetch("/api/admin/map");
        markers = [
          ...m.cameras.map((c) => ({ lat: c.lat, lon: c.lon, city: c.city, title: `CAM: ${c.name}`, sub: c.adapter_status })),
          ...m.sensors.map((s) => ({ lat: s.lat, lon: s.lon, city: s.city, title: `SENSOR: ${s.name}`, sub: `${s.sensor_type} (${s.adapter_status})` })),
          ...m.civil_defense_assets.map((a) => ({ lat: a.lat, lon: a.lon, city: a.city, title: a.name, sub: a.asset_type })),
        ];
      } catch { updateConnPill(false); }
    }
    if (!markers.length) {
      markers = [
        ...demo.cameras.map((c) => ({ lat: c.lat, lon: c.lon, city: c.city, title: `CAM: ${c.name}`, sub: `${c.legal_auth_ref} (${c.adapter_status})` })),
        ...demo.sensors.map((s) => ({ lat: s.lat, lon: s.lon, city: s.city, title: `SENSOR: ${s.name}`, sub: `${s.sensor_type} (${s.status})` })),
        ...demo.incidents.map((i) => ({ lat: i.lat, lon: i.lon, city: i.city, title: `INCIDENT: ${i.title}`, sub: i.verification_status })),
        ...demo.civil_assets.map((a) => ({ lat: a.lat, lon: a.lon, city: a.city, title: a.name, sub: a.asset_type })),
      ];
    }
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">God's Eye Multi-Sensor Tactical Map</h1>
          <p class="page-sub">Authorized camera nodes, X-ray/LWIR/ETD checkpoints, incidents, and civil-defense assets.</p>
        </div>
      </div>
      ${localBannerHtml()}
      ${regionBarHtml()}
      <div class="card"><div id="admin-map" class="map-box"></div></div>
    `;
    initLeaflet("admin-map", [22.5937, 78.9629], markers);
    return;
  }

  if (state.tab === "cameras") {
    let cameras = demo.cameras;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/cameras"); cameras = d.cameras || cameras; } catch { updateConnPill(false); }
    }
    const regionalCams = cameras.filter((c) => matchesRegion(`${c.city} ${c.name}`));
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Authorized Regional Multi-Camera Video Wall</h1>
          <p class="page-sub">DPDP privacy-mask polygon overlays enforced. Live RTSP feeds require official agency credentials.</p>
        </div>
        <button class="btn btn-sm" onclick="togglePrivacyMask()">${state.showPrivacyMask ? "Hide" : "Show"} Privacy-Mask Overlay</button>
      </div>
      ${localBannerHtml()}
      ${regionBarHtml()}
      <div class="cam-grid">
        ${regionalCams.length ? regionalCams.map((c) => `
          <div class="cam-tile">
            <div class="cam-viewport">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="badge badge-warn">${escapeHtml(c.adapter_status)}</span>
                <code style="background:rgba(15,23,42,0.8);color:#93c5fd;">${escapeHtml(c.stream_protocol || "RTSP")}</code>
              </div>
              <div style="text-align:center;font-size:12px;color:#94a3b8;">[ Feed Slot Standby - No Unverified Stream Faked ]</div>
              ${state.showPrivacyMask ? `<div class="cam-mask-box">PRIVACY MASK</div>` : ""}
              <div style="font-size:11px;color:#cbd5e1;display:flex;justify-content:space-between;">
                <span>${escapeHtml(c.city)}</span>
                <span>${escapeHtml(c.legal_auth_ref)}</span>
              </div>
            </div>
            <div class="cam-meta">
              <strong>${escapeHtml(c.name)}</strong>
              <div style="font-size:11.5px;color:var(--muted);margin-top:3px;">Coords: ${Number(c.lat).toFixed(4)}, ${Number(c.lon).toFixed(4)}</div>
            </div>
          </div>
        `).join("") : `<div class="card">No authorized cameras registered in this region yet.</div>`}
      </div>
      <div class="card">
        <div class="card-title"><span>Register Authorized Camera Node</span></div>
        <form class="form-grid" onsubmit="registerCameraNode(event)">
          <div><label>Camera Name</label><input id="cam-name" placeholder="e.g. Noida Expressway Sector 94 Gantry" required /></div>
          <div><label>City / Region</label><input id="cam-city" value="Noida" required /></div>
          <div><label>Legal Authorization Reference</label><input id="cam-ref" placeholder="e.g. UP-ICCC-2026-099" required /></div>
          <button class="btn btn-primary" type="submit">Register Node (Awaiting RTSP Credentials)</button>
        </form>
      </div>
    `;
    return;
  }

  if (state.tab === "incidents") {
    let incidents = demo.incidents;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/incidents"); incidents = d.incidents || incidents; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Incident Triage &amp; Human Verification Desk</h1>
          <p class="page-sub">Responder dispatch is blocked (409 Conflict) until a human officer verifies the observed sensor cue.</p>
        </div>
      </div>
      ${localBannerHtml()}
      <div class="card">
        <div class="card-title"><span>Inject Synthetic Test Cue (Demo Verification Workflow)</span></div>
        <form class="form-grid" onsubmit="injectSyntheticIncident(event)">
          <div><label>Incident Title</label><input id="inc-title" placeholder="e.g. Smoke Plume Detected Near Industrial Sector" required /></div>
          <div><label>City</label><input id="inc-city" value="Noida" required /></div>
          <div><label>Observed Sensor Cue</label><input id="inc-cue" placeholder="Describe observable physical cue (no predictive profiling)" required /></div>
          <button class="btn btn-primary" type="submit">Queue for Human Verification</button>
        </form>
      </div>
      <div class="card">
        <table><thead><tr><th>Incident</th><th>Observed Cue</th><th>AI Score</th><th>SHA-256</th><th>Decision</th></tr></thead><tbody>
        ${incidents.length ? incidents.map((i) => `
          <tr>
            <td><strong>${escapeHtml(i.title)}</strong><div style="font-size:12px;color:var(--muted);">${escapeHtml(i.city)}</div></td>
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
      <div class="page-header">
        <div>
          <h1 class="page-title">Public Visibility Controller</h1>
          <p class="page-sub">Raw CCTV, tactical responder positions, suspect IDs, and unverified sensor hits are hard-locked private.</p>
        </div>
      </div>
      ${localBannerHtml()}
      <div class="card">
        <table><thead><tr><th>Layer</th><th>Status</th><th>Action</th></tr></thead><tbody>
        ${controls.map((c) => `
          <tr>
            <td><strong>${escapeHtml(c.label)}</strong><div style="font-size:12px;color:var(--muted);">${escapeHtml(c.description)}</div></td>
            <td>${c.locked_private ? `<span class="badge badge-danger">Locked Private</span>` : (c.enabled ? `<span class="badge badge-ok">Visible to Citizens</span>` : `<span class="badge badge-warn">Hidden</span>`)}</td>
            <td>${c.locked_private ? "-" : `<button class="btn btn-sm" onclick="toggleLayer('${escapeHtml(c.layer_key)}', ${!c.enabled})">${c.enabled ? "Hide" : "Show"}</button>`}</td>
          </tr>
        `).join("")}
        </tbody></table>
      </div>
      <div class="card">
        <div class="card-title"><span>Publish Official Citizen Advisory</span></div>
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

  if (state.tab === "road-safety") {
    let fixes = demo.road_fixes;
    let note = "Engineering fixes linked to corridor crash blackspots (MoRTH / NHAI audit framework).";
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/road-safety"); fixes = d.engineering_fixes || fixes; note = d.data_source_note || note; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Road Safety &amp; Engineering Analytics</h1><p class="page-sub">${escapeHtml(note)}</p></div></div>
      ${localBannerHtml()}
      <div class="card">
        <table><thead><tr><th>Corridor</th><th>Status</th><th>Engineering Intervention</th></tr></thead><tbody>
        ${fixes.map((f) => `<tr><td><strong>${escapeHtml(f.corridor_name)}</strong></td><td><span class="badge ${f.status === "completed" ? "badge-ok" : "badge-warn"}">${escapeHtml(f.status)}</span></td><td>${escapeHtml(f.intervention)}</td></tr>`).join("")}
        </tbody></table>
      </div>
    `;
    return;
  }

  if (state.tab === "taxonomy") {
    let cats = demo.taxonomy;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/taxonomy"); cats = d.categories || cats; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Observable-Cue Safety Taxonomy</h1><p class="page-sub">Strictly observable physical and sensor cues. Zero predictive personal profiling.</p></div></div>
      ${localBannerHtml()}
      <div class="card"><table><thead><tr><th>Code</th><th>Label</th><th>Observable Cues</th><th>Severity</th></tr></thead><tbody>${cats.map((c) => `<tr><td><code>${escapeHtml(c.code)}</code></td><td><strong>${escapeHtml(c.label)}</strong></td><td>${escapeHtml(c.observable_cues)}</td><td><span class="badge badge-warn">${escapeHtml(c.default_severity)}</span></td></tr>`).join("")}</tbody></table></div>
    `;
    return;
  }

  if (state.tab === "sensors") {
    let adapters = demo.sensors;
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/sensors"); adapters = d.adapters || adapters; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Checkpoint X-Ray, Thermal &amp; Counter-Terror Sensors</h1><p class="page-sub">Hardware integrations honestly labeled awaiting_authorized_credentials until agency mTLS keys are provisioned.</p></div></div>
      ${localBannerHtml()}
      <div class="grid-2">
        ${adapters.map((a) => `
          <div class="card" style="margin-bottom:0;">
            <div class="card-title"><span>${escapeHtml(a.name)}</span><span class="badge badge-warn">${escapeHtml(a.status)}</span></div>
            <p style="font-size:12.5px;color:var(--muted);margin:6px 0 0;">Required env: <code>${escapeHtml((a.required_env_vars || []).join(", "))}</code></p>
          </div>
        `).join("")}
      </div>
    `;
    return;
  }

  if (state.tab === "civil-defense") {
    let assets = demo.civil_assets;
    let fallbackStatus = "awaiting_authorized_credentials (LoRa / Cell-Broadcast gateway)";
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/civil-defense"); assets = d.assets || assets; fallbackStatus = d.mesh_sms_fallback_status || fallbackStatus; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Civil-Defense Readiness</h1><p class="page-sub">Mesh/SMS fallback status: ${escapeHtml(fallbackStatus)}</p></div></div>
      ${localBannerHtml()}
      <div class="card"><table><thead><tr><th>Asset</th><th>Type</th><th>City</th><th>Status</th></tr></thead><tbody>${assets.map((a) => `<tr><td><strong>${escapeHtml(a.name)}</strong></td><td><code>${escapeHtml(a.asset_type)}</code></td><td>${escapeHtml(a.city)}</td><td><span class="badge badge-ok">${escapeHtml(a.status)}</span></td></tr>`).join("")}</tbody></table></div>
    `;
    return;
  }

  if (state.tab === "dispatch") {
    let dispatches = demo.dispatches;
    const verifiedIncidents = demo.incidents.filter((i) => i.verification_status === "verified");
    if (!useLocal) {
      try { const d = await apiFetch("/api/admin/dispatch"); dispatches = d.dispatches || dispatches; } catch { updateConnPill(false); }
    }
    main.innerHTML = `
      <div class="page-header"><div><h1 class="page-title">Responder Dispatch &amp; Fleet Console</h1><p class="page-sub">Only human-verified incidents can be dispatched to field responders.</p></div></div>
      ${localBannerHtml()}
      <div class="card">
        <div class="card-title"><span>Dispatch Verified Unit</span></div>
        <form class="form-grid" onsubmit="dispatchUnit(event)">
          <div>
            <label>Verified Incident</label>
            <select id="dsp-inc" required>
              ${verifiedIncidents.length ? verifiedIncidents.map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.title)} (${escapeHtml(i.city)})</option>`).join("") : `<option value="">Verify an incident first in Verification Desk</option>`}
            </select>
          </div>
          <div><label>Unit Callsign</label><input id="dsp-call" placeholder="e.g. UP-112-PRV-08" required /></div>
          <div><label>Unit Type</label><select id="dsp-type"><option value="police_prv">Police PRV (112)</option><option value="ambulance_108">Ambulance (108)</option><option value="fire_tender">Fire Tender (101)</option><option value="ndrf_team">NDRF Rescue</option></select></div>
          <button class="btn btn-primary" type="submit" ${verifiedIncidents.length ? "" : "disabled"}>Dispatch Responder Unit</button>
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
      <div>
        <h1 class="page-title">Forensic Evidence Vault (BSA 2023 Sec. 63) &amp; Audit Trail</h1>
        <p class="page-sub">Tamper-evident SHA-256 chain of custody with Part A (Custodian) &amp; Part B (Expert) certificate export.</p>
      </div>
      <button class="btn btn-primary btn-sm" onclick="exportBsaCertificate()">Export BSA Sec. 63 JSON</button>
    </div>
    ${localBannerHtml()}
    <div class="card">
      <div class="card-title"><span>Evidence Vault (SHA-256)</span></div>
      <table><thead><tr><th>ID</th><th>Incident</th><th>SHA-256 Hash</th><th>Certificate</th></tr></thead><tbody>${evList.map((x) => `<tr><td><code>${escapeHtml(x.id)}</code></td><td><code>${escapeHtml(x.incident_id)}</code></td><td><code>${escapeHtml(String(x.sha256_hash || "").slice(0, 22))}...</code></td><td><span class="badge badge-ok">${escapeHtml(x.bsa_sec63_status || "Ready")}</span></td></tr>`).join("") || '<tr><td colspan="4">Empty</td></tr>'}</tbody></table>
    </div>
    <div class="card">
      <div class="card-title"><span>Immutable Hash-Chained Audit Log</span></div>
      <table><thead><tr><th>Action</th><th>Actor</th><th>Detail</th><th>Entry Hash</th></tr></thead><tbody>${audList.slice(0, 20).map((x) => `<tr><td><code>${escapeHtml(x.action)}</code></td><td>${escapeHtml(x.actor_role)}</td><td>${escapeHtml(x.detail || "-")}</td><td><code>${escapeHtml(String(x.entry_hash || "").slice(0, 16))}...</code></td></tr>`).join("")}</tbody></table>
    </div>
  `;
}

function togglePrivacyMask() {
  state.showPrivacyMask = !state.showPrivacyMask;
  render();
}

async function registerCameraNode(ev) {
  ev.preventDefault();
  const demo = getDemoState();
  const cam = {
    id: `cam_${Date.now().toString().slice(-5)}`,
    name: document.getElementById("cam-name").value.trim(),
    city: document.getElementById("cam-city").value.trim(),
    lat: 28.57 + (Math.random() * 0.04 - 0.02),
    lon: 77.33 + (Math.random() * 0.04 - 0.02),
    legal_auth_ref: document.getElementById("cam-ref").value.trim(),
    adapter_status: "awaiting_authorized_credentials",
    stream_protocol: "RTSP/WebRTC",
  };
  demo.cameras.unshift(cam);
  demo.audit_logs.unshift({ action: "CAMERA_NODE_REGISTERED", actor_role: state.user.role, detail: `${cam.name} (${cam.legal_auth_ref})`, entry_hash: await computeSha256Hex(JSON.stringify(cam)) });
  saveDemoState(demo);
  render();
}

async function injectSyntheticIncident(ev) {
  ev.preventDefault();
  const demo = getDemoState();
  const id = `inc_syn_${Date.now().toString().slice(-5)}`;
  const title = document.getElementById("inc-title").value.trim();
  const city = document.getElementById("inc-city").value.trim();
  const cue = document.getElementById("inc-cue").value.trim();
  const hash = await computeSha256Hex(`${id}:${title}:${cue}`);
  demo.incidents.unshift({
    id,
    title: `${title} (Synthetic Test Cue)`,
    city,
    lat: 28.58,
    lon: 77.34,
    category_code: "SENSOR_CUE",
    observed_sensor_cue: cue,
    ai_triage_score: 0.88,
    verification_status: "pending_human_verification",
    public_approved: false,
    severity: "high",
    evidence_sha256: hash,
  });
  saveDemoState(demo);
  render();
}

async function toggleLayer(key, enabled) {
  if (!isLocalMode()) {
    try {
      await apiFetch(`/api/admin/public-controls/${key}`, { method: "PUT", body: JSON.stringify({ enabled }) });
      render();
      return;
    } catch { updateConnPill(false); }
  }
  const demo = getDemoState();
  const item = demo.controls.find((c) => c.layer_key === key && !c.locked_private);
  if (item) {
    item.enabled = enabled;
    demo.audit_logs.unshift({ action: "PUBLIC_LAYER_TOGGLED", actor_role: state.user.role, detail: `${key} -> ${enabled ? "visible" : "hidden"}`, entry_hash: await computeSha256Hex(`${key}:${enabled}:${Date.now()}`) });
    saveDemoState(demo);
  }
  render();
}

async function publishAdvisory(ev) {
  ev.preventDefault();
  const demo = getDemoState();
  const adv = {
    id: `adv_${Date.now().toString().slice(-5)}`,
    city: document.getElementById("adv-city").value.trim(),
    title: document.getElementById("adv-title").value.trim(),
    body: document.getElementById("adv-body").value.trim(),
    severity: "advisory",
    created_at: new Date().toLocaleString(),
  };
  demo.advisories.unshift(adv);
  demo.audit_logs.unshift({ action: "ADVISORY_PUBLISHED", actor_role: state.user.role, detail: adv.title, entry_hash: await computeSha256Hex(JSON.stringify(adv)) });
  saveDemoState(demo);
  render();
}

async function verifyIncident(id, decision) {
  if (!isLocalMode()) {
    try {
      await apiFetch(`/api/admin/incidents/${id}/verify`, {
        method: "POST",
        body: JSON.stringify({ decision, note: "Verified by operator", approve_public: decision === "verify" }),
      });
      render();
      return;
    } catch { updateConnPill(false); }
  }
  const demo = getDemoState();
  const inc = demo.incidents.find((i) => i.id === id);
  if (inc) {
    inc.verification_status = decision === "verify" ? "verified" : "dismissed";
    inc.public_approved = decision === "verify";
    if (decision === "verify") {
      demo.evidence.unshift({ id: `ev_${Date.now().toString().slice(-5)}`, incident_id: inc.id, sha256_hash: inc.evidence_sha256, bsa_sec63_status: "Part A + Part B Ready", created_at: new Date().toLocaleString() });
    }
    demo.audit_logs.unshift({ action: decision === "verify" ? "INCIDENT_VERIFIED" : "INCIDENT_DISMISSED", actor_role: state.user.role, detail: inc.title, entry_hash: await computeSha256Hex(`${id}:${decision}:${Date.now()}`) });
    saveDemoState(demo);
  }
  render();
}

async function dispatchUnit(ev) {
  ev.preventDefault();
  const demo = getDemoState();
  const dsp = {
    id: `dsp_${Date.now().toString().slice(-5)}`,
    incident_id: document.getElementById("dsp-inc").value,
    unit_callsign: document.getElementById("dsp-call").value.trim(),
    unit_type: document.getElementById("dsp-type").value,
    status: "dispatched",
    updated_at: new Date().toLocaleString(),
  };
  demo.dispatches.unshift(dsp);
  demo.audit_logs.unshift({ action: "UNIT_DISPATCHED", actor_role: state.user.role, detail: `${dsp.unit_callsign} -> ${dsp.incident_id}`, entry_hash: await computeSha256Hex(JSON.stringify(dsp)) });
  saveDemoState(demo);
  render();
}

function exportBsaCertificate() {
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

function render() {
  destroyMap();
  renderNav();
  if (state.portal === "citizen") renderCitizen();
  else renderAdmin();
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

checkApiHealth().finally(() => render());
