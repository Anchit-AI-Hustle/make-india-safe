/* Make India Safe - Desktop Web & Mobile PWA Client */

const API_BASE = window.MIS_API_BASE || (window.location.hostname.includes("pages.dev") || window.location.hostname === "make-india-safe.anchit-tandon.com"
  ? "https://api-make-india-safe.anchit-tandon.com"
  : "");

const state = {
  portal: "citizen",
  tab: "home",
  token: localStorage.getItem("mis_token") || "",
  user: JSON.parse(localStorage.getItem("mis_user") || "null"),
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
  { id: "cameras", label: "Cameras" },
  { id: "incidents", label: "Verification Desk" },
  { id: "public-controls", label: "Public Controls" },
  { id: "road-safety", label: "Road Safety" },
  { id: "taxonomy", label: "Taxonomy" },
  { id: "sensors", label: "X-Ray & Sensors" },
  { id: "civil-defense", label: "Civil Defense" },
  { id: "dispatch", label: "Dispatch" },
  { id: "evidence", label: "Evidence & Audit" },
];

async function apiFetch(path, opts = {}) {
  const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  const res = await fetch(`${API_BASE}${path}`, Object.assign({}, opts, { headers }));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.detail || `Request failed (${res.status})`); err.status = res.status; throw err; }
  return data;
}

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function switchPortal(portal) {
  state.portal = portal;
  state.tab = portal === "citizen" ? "home" : "overview";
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
    .map((t) => `<button class="nav-item ${state.tab === t.id ? "active" : ""}" onclick="switchTab('${t.id}')">${escapeHtml(t.label)}</button>`)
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

const REGIONS = {
  all: { label: "All India", center: [22.5937, 78.9629], zoom: 5, cities: [] },
  world: { label: "World View (Max Zoom-Out)", center: [20.0, 40.0], zoom: 2, cities: [] },
  ncr: { label: "Delhi-NCR / Noida", center: [28.58, 77.33], zoom: 13, cities: ["noida", "delhi", "gurugram", "ghaziabad", "ncr"] },
  maharashtra: { label: "Maharashtra (Nagpur / Samruddhi)", center: [20.55, 76.6], zoom: 8, cities: ["nagpur", "mumbai", "pune", "samruddhi", "nashik", "maharashtra"] },
  punjab: { label: "Punjab (Attari Border)", center: [31.604, 74.573], zoom: 13, cities: ["attari", "amritsar", "punjab"] },
  karnataka: { label: "Karnataka (Bengaluru)", center: [12.9716, 77.5946], zoom: 13, cities: ["bengaluru", "bangalore", "karnataka"] },
  tamilnadu: { label: "Tamil Nadu (Chennai)", center: [13.0827, 80.2707], zoom: 13, cities: ["chennai", "tamil nadu"] },
};

state.region = "all";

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
    <div class="card" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;">
      <strong style="font-size:13px;">Regional Live Feed &amp; Map Scope:</strong>
      <select onchange="setRegion(this.value)" style="max-width:280px;padding:6px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:13px;">
        ${Object.keys(REGIONS).map((k) => `<option value="${k}" ${state.region === k ? "selected" : ""}>${escapeHtml(REGIONS[k].label)}</option>`).join("")}
      </select>
      <span style="font-size:12px;color:#64748b;">Zoom: World (2) to Ultra-HD Street/Lane Magnification (22)</span>
    </div>
  `;
}

function initLeaflet(elId, center, markers) {
  const el = document.getElementById(elId);
  if (!el || typeof L === "undefined") return;
  destroyMap();
  const r = REGIONS[state.region] || REGIONS.all;
  const viewCenter = state.region && state.region !== "all" ? r.center : (center || r.center);
  const viewZoom = state.region && state.region !== "all" ? r.zoom : 11;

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

async function renderCitizen() {
  const main = document.getElementById("main-content");
  if (state.tab === "home") {
    try {
      const feed = await apiFetch("/api/citizen/feed");
      const badgeCls = feed.banner_status === "emergency" ? "badge-danger" : (feed.banner_status === "advisory" ? "badge-warn" : "badge-ok");
      main.innerHTML = `
        <h1 class="page-title">Public Safety Feed</h1>
        <p class="page-sub">Showing only government-approved public advisories and emergency contacts.</p>
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Local Status</strong>
            <span class="badge ${badgeCls}">${escapeHtml(feed.banner_status)}</span>
          </div>
        </div>
        ${feed.advisories.map((a) => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;gap:8px;">
              <strong>${escapeHtml(a.title)}</strong>
              <span class="badge badge-info">${escapeHtml(a.city)}</span>
            </div>
            <p style="margin:8px 0 0;color:#334155;font-size:13.5px;">${escapeHtml(a.body)}</p>
          </div>
        `).join("")}
        <div class="card">
          <strong>Emergency Helplines (India)</strong>
          <div class="grid-kpi" style="margin-top:10px;margin-bottom:0;">
            ${feed.helplines.map((h) => `<div class="card" style="margin:0;padding:10px;"><div class="kpi-val" style="font-size:20px;">${escapeHtml(h.number)}</div><div class="kpi-label">${escapeHtml(h.label)}</div></div>`).join("")}
          </div>
        </div>
      `;
    } catch (e) {
      main.innerHTML = `
        <h1 class="page-title">Public Safety Feed (Offline Resilient Mode)</h1>
        <p class="page-sub">Live API unreachable right now. Official India emergency helplines and offline guides remain active.</p>
        <div class="card">
          <strong>Emergency Helplines (India - Tap to Dial)</strong>
          <div class="grid-kpi" style="margin-top:10px;margin-bottom:0;">
            ${[
              { n: "112", l: "National Emergency" },
              { n: "100", l: "Police" },
              { n: "101", l: "Fire & Rescue" },
              { n: "102", l: "Ambulance" },
              { n: "108", l: "Disaster / Trauma" },
              { n: "1098", l: "Childline India" },
              { n: "1930", l: "Cyber Crime" },
            ].map((h) => `<a href="tel:${h.n}" class="card" style="margin:0;padding:10px;text-decoration:none;color:inherit;display:block;"><div class="kpi-val" style="font-size:20px;">${h.n}</div><div class="kpi-label">${h.l}</div></a>`).join("")}
          </div>
        </div>
      `;
    }
    return;
  }

  if (state.tab === "map") {
    main.innerHTML = `
      <h1 class="page-title">Live Safe-Route &amp; Hazard Map</h1>
      <p class="page-sub">Verified public incidents, hospitals, and shelters only. Raw CCTV is never exposed.</p>
      ${regionBarHtml()}<div class="card"><div id="citizen-map" class="map-box"></div></div>
    `;
    try {
      const data = await apiFetch("/api/citizen/map");
      const markers = [
        ...data.verified_public_incidents.map((i) => ({ lat: i.lat, lon: i.lon, title: i.title, sub: i.severity })),
        ...data.public_services.map((s) => ({ lat: s.lat, lon: s.lon, title: s.name, sub: s.asset_type })),
      ];
      initLeaflet("citizen-map", [28.58, 77.33], markers);
    } catch (e) {
      initLeaflet("citizen-map", [28.58, 77.33], [{ lat: 28.58, lon: 77.33, city: "Noida", title: "Noida Sector 18 Civic Hub", sub: "Offline reference point (API offline)" }]);
    }
    return;
  }

  if (state.tab === "sos") {
    main.innerHTML = `
      <h1 class="page-title">One-Tap SOS &amp; Incident Report</h1>
      <p class="page-sub">For immediate life-threatening emergencies, dial 112 directly.</p>
      <div class="card">
        <button class="btn btn-danger" onclick="sendCitizenSos()">Send Emergency SOS Signal</button>
        <div id="sos-status" style="margin-top:10px;font-size:13px;"></div>
      </div>
      <div class="card">
        <strong>Report Road Hazard / Non-Emergency Tip</strong>
        <form class="form-grid" onsubmit="submitHazardReport(event)" style="margin-top:10px;">
          <div><label>Type</label><select id="rep-type"><option value="road_hazard">Road Hazard</option><option value="waterlogging">Waterlogging</option><option value="public_safety_tip">Public Safety Tip</option></select></div>
          <div><label>City</label><input id="rep-city" value="Noida" required /></div>
          <div><label>Description</label><textarea id="rep-desc" rows="3" required placeholder="Describe what you observed"></textarea></div>
          <button class="btn btn-primary" type="submit">Submit Report</button>
        </form>
        <div id="rep-status" style="margin-top:10px;font-size:13px;"></div>
      </div>
    `;
    return;
  }

  if (state.tab === "alerts") {
    try {
      const data = await apiFetch("/api/citizen/alerts");
      main.innerHTML = `
        <h1 class="page-title">Civil-Defense Alerts &amp; Safety Guides</h1>
        <p class="page-sub">Cached offline by the service worker for low-connectivity resilience.</p>
        ${data.offline_guides.map((g) => `
          <div class="card">
            <strong>${escapeHtml(g.title)}</strong>
            <ol style="margin:8px 0 0;padding-left:18px;font-size:13.5px;">
              ${g.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
            </ol>
          </div>
        `).join("")}
      `;
    } catch (e) {
      main.innerHTML = `
        <h1 class="page-title">Civil-Defense Guides (Offline Ready)</h1>
        <p class="page-sub">Cached survival steps available without internet connectivity.</p>
        <div class="card"><strong>Fire / Smoke Evacuation</strong><ol style="margin:8px 0 0;padding-left:18px;font-size:13.5px;"><li>Stay low beneath smoke.</li><li>Use stairs, never lifts.</li><li>Dial 101 or 112 once outside.</li></ol></div>
        <div class="card"><strong>Road Crash First Aid</strong><ol style="margin:8px 0 0;padding-left:18px;font-size:13.5px;"><li>Move to a safe shoulder if able.</li><li>Dial 112 or 108 immediately.</li><li>Do not move seriously injured people unless fire threatens.</li></ol></div>
        <div class="card"><strong>Waterlogging / Flash Flood</strong><ol style="margin:8px 0 0;padding-left:18px;font-size:13.5px;"><li>Avoid driving or walking through moving water.</li><li>Move to higher ground and follow NDMA SACHET alerts.</li></ol></div>
      `;
    }
    return;
  }

  main.innerHTML = `
    <h1 class="page-title">Profile, Sign In &amp; Settings</h1>
    ${renderPhoneAuthCard("citizen")}
    <div class="card">
      <p style="font-size:13.5px;">Citizens see only government-approved public layers. Location is opt-in and never shared with third-party family apps.</p>
      <form class="form-grid" onsubmit="saveCitizenSettings(event)">
        <div><label>Language</label><select id="set-lang"><option value="en">English</option><option value="hi">Hindi</option></select></div>
        <div><label>Alert Radius (km)</label><input id="set-radius" type="number" value="${escapeHtml((state.user && state.user.location_radius_km) || 10)}" min="1" max="100" /></div>
        <button class="btn btn-primary" type="submit">Save Preferences</button>
        <div id="set-status" style="font-size:13px;color:#0f766e;"></div>
      </form>
    </div>
  `;
}

state.authMode = "login";
state.pendingSignup = null;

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
  if (window.crypto && window.crypto.subtle) {
    const buf = new TextEncoder().encode(`mis_pin_v1:${phone}:${pin}`);
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `pin_${phone}_${pin}`;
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
          <div style="font-size:12.5px;color:#475569;">Mobile: +91 ${escapeHtml(state.user.phone || state.user.email || "-")} | Role: ${escapeHtml(state.user.role)}${state.user.local_only ? " (Local PIN session)" : ""}</div>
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
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button type="button" class="btn btn-sm ${!isSignup ? "btn-primary" : ""}" onclick="setAuthMode('login')">Sign In</button>
        <button type="button" class="btn btn-sm ${isSignup ? "btn-primary" : ""}" onclick="setAuthMode('signup')">New User? Set 4-Digit PIN</button>
      </div>
      ${pending ? `<div style="background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:12px;">No account found for <strong>+91 ${escapeHtml(prePhone)}</strong>. We kept your mobile number and 4-digit PIN ready - just add your name and city below to sign up and sign in immediately.</div>` : ""}
      <form class="form-grid" onsubmit="phoneAuthSubmit(event, '${escapeHtml(defaultRole)}')">
        <div>
          <label>Mobile Number (10 digits)</label>
          <input id="ph-num" type="tel" inputmode="numeric" maxlength="14" value="${escapeHtml(prePhone)}" placeholder="9876543210" ${pending ? "readonly" : ""} required />
        </div>
        <div>
          <label>${isSignup ? "4-Digit PIN" : "4-Digit PIN"}</label>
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
        <div id="login-err" style="color:#b91c1c;font-size:13px;"></div>
      </form>
      <p style="font-size:12px;color:#64748b;margin-top:10px;">Simple mobile number + user-set 4-digit PIN. If your number is new, we automatically carry your details into quick sign-up.</p>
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
  if (!state.token || (state.user && state.user.local_only)) {
    localStorage.setItem("mis_prefs", JSON.stringify({ language, location_radius_km }));
    statusEl.textContent = "Preferences saved locally on this device.";
    return;
  }
  try {
    await apiFetch("/api/citizen/settings", { method: "PUT", body: JSON.stringify({ language, location_radius_km }) });
    statusEl.textContent = "Preferences saved to your account.";
  } catch (e) {
    statusEl.textContent = e.message;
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
  } catch (e) {
    out.textContent = e.message;
  }
}

async function submitHazardReport(ev) {
  ev.preventDefault();
  const out = document.getElementById("rep-status");
  try {
    const res = await apiFetch("/api/citizen/reports", {
      method: "POST",
      body: JSON.stringify({
        report_type: document.getElementById("rep-type").value,
        is_sos: false,
        description: document.getElementById("rep-desc").value,
        city: document.getElementById("rep-city").value,
        lat: 28.58,
        lon: 77.33,
      }),
    });
    out.innerHTML = `<span class="badge badge-ok">Submitted</span> Ticket: <code>${escapeHtml(res.id)}</code> (SHA-256: <code>${escapeHtml(res.evidence_sha256.slice(0, 12))}...</code>)`;
  } catch (e) {
    out.textContent = e.message;
  }
}

function adminLogout() {
  state.token = "";
  state.user = null;
  localStorage.removeItem("mis_token");
  localStorage.removeItem("mis_user");
  render();
}

async function renderAdmin() {
  const main = document.getElementById("main-content");
  if (!state.token || !state.user || state.user.role === "citizen") {
    main.innerHTML = `
      <h1 class="page-title">Government Command Admin Sign In</h1>
      <p class="page-sub">Sign in with your 10-digit mobile number and 4-digit PIN. Raw CCTV and tactical layers are never exposed publicly.</p>
      ${renderPhoneAuthCard("national_commander")}
    `;
    return;
  }

  if (state.user.local_only) {
    main.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <h1 class="page-title">Command Admin (Local PIN Session)</h1>
          <p class="page-sub">Signed in as ${escapeHtml(state.user.full_name)} (+91 ${escapeHtml(state.user.phone)}).</p>
        </div>
        <button class="btn btn-sm" onclick="adminLogout()">Sign Out</button>
      </div>
      <div class="card">
        <strong>Backend API is currently offline</strong>
        <p style="margin:8px 0 0;color:#475569;font-size:13.5px;">Your 4-digit PIN sign-in succeeded locally on this device. Connect the FastAPI backend to load live command tables, audit logs, and verification queues.</p>
      </div>
    `;
    return;
  }

  try {
    if (state.tab === "overview") {
      const ov = await apiFetch("/api/admin/overview");
      const k = ov.kpis;
      main.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h1 class="page-title">Command Overview</h1>
            <p class="page-sub">Signed in as ${escapeHtml(state.user.full_name)} (${escapeHtml(state.user.role)})</p>
          </div>
          <button class="btn btn-sm" onclick="adminLogout()">Sign Out</button>
        </div>
        <div class="grid-kpi">
          <div class="card" style="margin:0;"><div class="kpi-label">Active Incidents</div><div class="kpi-val">${k.active_incidents}</div></div>
          <div class="card" style="margin:0;"><div class="kpi-label">Pending Verification</div><div class="kpi-val">${k.pending_human_verification}</div></div>
          <div class="card" style="margin:0;"><div class="kpi-label">Dispatched Units</div><div class="kpi-val">${k.dispatched_units}</div></div>
          <div class="card" style="margin:0;"><div class="kpi-label">Open Citizen SOS</div><div class="kpi-val">${k.open_citizen_sos}</div></div>
          <div class="card" style="margin:0;"><div class="kpi-label">Cameras Registered</div><div class="kpi-val">${k.cameras_registered}</div></div>
          <div class="card" style="margin:0;"><div class="kpi-label">Multi-Sensor Nodes</div><div class="kpi-val">${k.sensors_registered}</div></div>
        </div>
        <div class="card">
          <strong>Priority Triage Queue</strong>
          <table><thead><tr><th>Title</th><th>Category</th><th>AI Score</th><th>Verification</th></tr></thead><tbody>
          ${ov.priority_triage_queue.length ? ov.priority_triage_queue.map((i) => `
            <tr><td>${escapeHtml(i.title)}</td><td>${escapeHtml(i.category_code)}</td><td>${escapeHtml(i.ai_triage_score)}</td><td><span class="badge ${i.verification_status === 'verified' ? 'badge-ok' : 'badge-warn'}">${escapeHtml(i.verification_status)}</span></td></tr>
          `).join("") : `<tr><td colspan="4">No incidents queued. Ingest a sensor cue from the Verification Desk or X-Ray &amp; Sensors console.</td></tr>`}
          </tbody></table>
        </div>
      `;
      return;
    }

    if (state.tab === "map") {
      const m = await apiFetch("/api/admin/map");
      main.innerHTML = `<h1 class="page-title">God's Eye Multi-Sensor Tactical Map</h1><p class="page-sub">Authorized camera nodes, X-ray/LWIR/ETD checkpoints, and critical infrastructure.</p>${regionBarHtml()}<div class="card"><div id="admin-map" class="map-box"></div></div>`;
      const markers = [
        ...m.cameras.map((c) => ({ lat: c.lat, lon: c.lon, title: c.name, sub: c.adapter_status })),
        ...m.sensors.map((s) => ({ lat: s.lat, lon: s.lon, title: s.name, sub: `${s.sensor_type} (${s.adapter_status})` })),
        ...m.civil_defense_assets.map((a) => ({ lat: a.lat, lon: a.lon, title: a.name, sub: a.asset_type })),
      ];
      initLeaflet("admin-map", [28.59, 77.32], markers);
      return;
    }

    if (state.tab === "public-controls") {
      const data = await apiFetch("/api/admin/public-controls");
      main.innerHTML = `
        <h1 class="page-title">Public Visibility Controller</h1>
        <p class="page-sub">Control exactly what citizens see. Raw CCTV, tactical ops, suspect IDs, and unverified sensor hits are hard-locked private.</p>
        <div class="card">
          <table><thead><tr><th>Layer</th><th>Status</th><th>Action</th></tr></thead><tbody>
          ${data.controls.map((c) => `
            <tr>
              <td><strong>${escapeHtml(c.label)}</strong><div style="font-size:12px;color:#64748b;">${escapeHtml(c.description)}</div></td>
              <td>${c.locked_private ? `<span class="badge badge-danger">Locked Private</span>` : (c.enabled ? `<span class="badge badge-ok">Visible</span>` : `<span class="badge badge-warn">Hidden</span>`)}</td>
              <td>${c.locked_private ? "-" : `<button class="btn btn-sm" onclick="toggleLayer('${escapeHtml(c.layer_key)}', ${!c.enabled})">${c.enabled ? "Hide" : "Show"}</button>`}</td>
            </tr>
          `).join("")}
          </tbody></table>
        </div>
      `;
      return;
    }

    if (state.tab === "incidents") {
      const data = await apiFetch("/api/admin/incidents");
      main.innerHTML = `
        <h1 class="page-title">Incident Triage &amp; Human Verification Desk</h1>
        <p class="page-sub">Dispatch is blocked (409 Conflict) until a human verifies the observed sensor cue.</p>
        <div class="card">
          <table><thead><tr><th>Incident</th><th>Observed Cue</th><th>AI Score</th><th>SHA-256</th><th>Decision</th></tr></thead><tbody>
          ${data.incidents.length ? data.incidents.map((i) => `
            <tr>
              <td><strong>${escapeHtml(i.title)}</strong><div>${escapeHtml(i.city)}</div></td>
              <td>${escapeHtml(i.observed_sensor_cue)}</td>
              <td>${escapeHtml(i.ai_triage_score)}</td>
              <td><code>${escapeHtml(i.evidence_sha256.slice(0, 12))}...</code></td>
              <td>${i.verification_status === "pending_human_verification"
                ? `<button class="btn btn-primary btn-sm" onclick="verifyIncident('${escapeHtml(i.id)}','verify')">Verify</button> <button class="btn btn-sm" onclick="verifyIncident('${escapeHtml(i.id)}','dismiss')">Dismiss</button>`
                : `<span class="badge badge-ok">${escapeHtml(i.verification_status)}</span>`}</td>
            </tr>
          `).join("") : `<tr><td colspan="5">No incidents yet.</td></tr>`}
          </tbody></table>
        </div>
      `;
      return;
    }

    if (state.tab === "sensors") {
      const data = await apiFetch("/api/admin/sensors");
      main.innerHTML = `
        <h1 class="page-title">Checkpoint X-Ray, Thermal &amp; Counter-Terror Sensors</h1>
        <p class="page-sub">Physical hardware adapters clearly labeled awaiting_authorized_credentials.</p>
        ${data.adapters.map((a) => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${escapeHtml(a.name)}</strong>
              <span class="badge badge-warn">${escapeHtml(a.status)}</span>
            </div>
            <p style="font-size:12.5px;color:#475569;margin:6px 0 0;">Required env: <code>${escapeHtml(a.required_env_vars.join(", "))}</code></p>
          </div>
        `).join("")}
      `;
      return;
    }

    if (state.tab === "cameras") {
      const data = await apiFetch("/api/admin/cameras");
      const regionalCams = data.cameras.filter((c) => matchesRegion(`${c.city} ${c.name}`));
      main.innerHTML = `
        <h1 class="page-title">Authorized Regional Live Video &amp; RTSP Wall</h1>
        ${regionBarHtml()}
        <div class="card"><table><thead><tr><th>Camera</th><th>City / Region</th><th>Legal Ref</th><th>Adapter Status</th></tr></thead><tbody>
        ${regionalCams.length ? regionalCams.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.city)}</td><td><code>${escapeHtml(c.legal_auth_ref)}</code></td><td><span class="badge badge-warn">${escapeHtml(c.adapter_status)}</span></td></tr>`).join("") : `<tr><td colspan="4">No authorized cameras registered in this region yet.</td></tr>`}
        </tbody></table></div>
      `;
      return;
    }

    if (state.tab === "taxonomy") {
      const data = await apiFetch("/api/admin/taxonomy");
      main.innerHTML = `<h1 class="page-title">Crime &amp; Public Safety Taxonomy</h1><div class="card"><table><thead><tr><th>Code</th><th>Label</th><th>Observable Cues</th><th>Severity</th></tr></thead><tbody>${data.categories.map((c) => `<tr><td><code>${escapeHtml(c.code)}</code></td><td>${escapeHtml(c.label)}</td><td>${escapeHtml(c.observable_cues)}</td><td>${escapeHtml(c.default_severity)}</td></tr>`).join("")}</tbody></table></div>`;
      return;
    }

    if (state.tab === "road-safety") {
      const data = await apiFetch("/api/admin/road-safety");
      main.innerHTML = `<h1 class="page-title">Road Safety &amp; Engineering Analytics</h1><p class="page-sub">${escapeHtml(data.data_source_note)}</p><div class="card">${data.engineering_fixes.map((f) => `<div><strong>${escapeHtml(f.corridor_name)}</strong> (${escapeHtml(f.status)}) - ${escapeHtml(f.intervention)}</div>`).join("")}</div>`;
      return;
    }

    if (state.tab === "civil-defense") {
      const data = await apiFetch("/api/admin/civil-defense");
      main.innerHTML = `<h1 class="page-title">Civil-Defense Readiness</h1><p class="page-sub">Mesh/SMS fallback status: ${escapeHtml(data.mesh_sms_fallback_status)}</p><div class="card"><table><thead><tr><th>Asset</th><th>Type</th><th>City</th><th>Status</th></tr></thead><tbody>${data.assets.map((a) => `<tr><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.asset_type)}</td><td>${escapeHtml(a.city)}</td><td>${escapeHtml(a.status)}</td></tr>`).join("")}</tbody></table></div>`;
      return;
    }

    if (state.tab === "dispatch") {
      const data = await apiFetch("/api/admin/dispatch");
      main.innerHTML = `<h1 class="page-title">Responder Dispatch &amp; Fleet Console</h1><div class="card">${data.dispatches.length ? data.dispatches.map((d) => `<div>${escapeHtml(d.unit_callsign)} (${escapeHtml(d.unit_type)}) - ${escapeHtml(d.status)}</div>`).join("") : "No active dispatches."}</div>`;
      return;
    }

    if (state.tab === "evidence") {
      const [ev, aud] = await Promise.all([apiFetch("/api/admin/evidence"), apiFetch("/api/admin/audit")]);
      main.innerHTML = `
        <h1 class="page-title">Forensic Evidence Vault (BSA 2023 Sec. 63) &amp; Audit Trail</h1>
        <div class="card"><strong>Evidence Vault (SHA-256)</strong><table><thead><tr><th>ID</th><th>Incident</th><th>SHA-256</th></tr></thead><tbody>${ev.evidence.map((x) => `<tr><td>${escapeHtml(x.id)}</td><td>${escapeHtml(x.incident_id)}</td><td><code>${escapeHtml(x.sha256_hash.slice(0, 18))}...</code></td></tr>`).join("") || '<tr><td colspan="3">Empty</td></tr>'}</tbody></table></div>
        <div class="card"><strong>Immutable Hash-Chained Audit Log</strong><table><thead><tr><th>Action</th><th>Actor</th><th>Entry Hash</th></tr></thead><tbody>${aud.audit_logs.slice(0, 15).map((x) => `<tr><td>${escapeHtml(x.action)}</td><td>${escapeHtml(x.actor_role)}</td><td><code>${escapeHtml(x.entry_hash.slice(0, 16))}...</code></td></tr>`).join("")}</tbody></table></div>
      `;
    }
  } catch (e) {
    main.innerHTML = `<div class="card">${escapeHtml(e.message)}</div>`;
  }
}

async function toggleLayer(key, enabled) {
  await apiFetch(`/api/admin/public-controls/${key}`, { method: "PUT", body: JSON.stringify({ enabled }) });
  render();
}

async function verifyIncident(id, decision) {
  await apiFetch(`/api/admin/incidents/${id}/verify`, {
    method: "POST",
    body: JSON.stringify({ decision, note: "Verified by operator", approve_public: decision === "verify" }),
  });
  render();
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

render();
