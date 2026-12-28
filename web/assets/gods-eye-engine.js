/* Make India Safe - God's Eye Global & India Tactical Triangulation Console
 * Lawful Command Architecture: Authorized municipal/ICCC camera corridors,
 * public road maps, Street View 360, and labeled tactical telemetry simulations.
 * Zero covert access to private phones or personal devices.
 */

(function () {
  const GODS_EYE_NODES = [
    // India-First National Command Grid
    { id: "IND-DEL-01", region: "india", city: "New Delhi", country: "India", name: "Outer Ring Rd / Greater Kailash-2 Flyover", lat: 28.5417, lon: 77.2387, bearing: 95, lanes: 6, limit: 60, auth: "DELHI-ICCC-2026-101" },
    { id: "IND-DEL-02", region: "india", city: "New Delhi", country: "India", name: "Connaught Place Inner Circle Radial 4", lat: 28.6315, lon: 77.2167, bearing: 180, lanes: 4, limit: 50, auth: "DELHI-ICCC-2026-104" },
    { id: "IND-DEL-03", region: "india", city: "New Delhi", country: "India", name: "India Gate C-Hexagon Arterial", lat: 28.6129, lon: 77.2295, bearing: 45, lanes: 6, limit: 50, auth: "DELHI-ICCC-2026-108" },
    { id: "IND-NOI-01", region: "india", city: "Noida", country: "India", name: "DND Flyway Toll Plaza Gantry 04", lat: 28.5701, lon: 77.3112, bearing: 110, lanes: 8, limit: 70, auth: "UP-ICCC-2026-041" },
    { id: "IND-NOI-02", region: "india", city: "Noida", country: "India", name: "Noida Sector 18 Metro Arterial", lat: 28.5708, lon: 77.3261, bearing: 260, lanes: 4, limit: 50, auth: "UP-ICCC-2026-042" },
    { id: "IND-GGN-01", region: "india", city: "Gurugram", country: "India", name: "DLF Cyber City NH-48 Interchange", lat: 28.4949, lon: 77.0895, bearing: 215, lanes: 8, limit: 80, auth: "HR-GMDA-2026-019" },
    { id: "IND-MUM-01", region: "india", city: "Mumbai", country: "India", name: "Bandra-Worli Sea Link / BKC Approach", lat: 19.0653, lon: 72.8687, bearing: 165, lanes: 8, limit: 80, auth: "MUM-CCTV-2026-312" },
    { id: "IND-BLR-01", region: "india", city: "Bengaluru", country: "India", name: "Silk Board Flyover / ORR Junction", lat: 12.9177, lon: 77.6238, bearing: 85, lanes: 6, limit: 60, auth: "BTP-BLR-2026-205" },
    { id: "IND-CHE-01", region: "india", city: "Chennai", country: "India", name: "Marina Beach Kamarajar Salai Cam 01", lat: 13.0500, lon: 80.2824, bearing: 10, lanes: 6, limit: 60, auth: "CHN-ICCC-2026-077" },
    { id: "IND-HYD-01", region: "india", city: "Hyderabad", country: "India", name: "HITEC City Cyber Towers Arterial", lat: 17.4504, lon: 78.3810, bearing: 140, lanes: 6, limit: 60, auth: "HYD-TGCCC-2026-088" },
    { id: "IND-KOL-01", region: "india", city: "Kolkata", country: "India", name: "Howrah Bridge East Approach", lat: 22.5851, lon: 88.3468, bearing: 270, lanes: 6, limit: 50, auth: "KOL-KP-2026-054" },
    { id: "IND-ATT-01", region: "india", city: "Attari", country: "India", name: "Attari ICP Border Freight Gate North", lat: 31.6048, lon: 74.5732, bearing: 300, lanes: 4, limit: 40, auth: "LPAI-PB-2026-008" },
    // Global Partner Corridors
    { id: "GLB-LON-01", region: "global", city: "London", country: "UK", name: "Westminster / Parliament Sq Corridor", lat: 51.5007, lon: -0.1246, bearing: 90, lanes: 4, limit: 48, auth: "TFL-DEMO-CORRIDOR" },
    { id: "GLB-NYC-01", region: "global", city: "New York", country: "USA", name: "Midtown Broadway / Times Sq Arterial", lat: 40.7580, lon: -73.9855, bearing: 200, lanes: 5, limit: 40, auth: "NYCDOT-DEMO-CORRIDOR" },
    { id: "GLB-TYO-01", region: "global", city: "Tokyo", country: "Japan", name: "Shibuya Scramble Crossing Hub", lat: 35.6595, lon: 139.7004, bearing: 40, lanes: 6, limit: 50, auth: "TMPD-DEMO-CORRIDOR" },
    { id: "GLB-SIN-01", region: "global", city: "Singapore", country: "Singapore", name: "Marina Bay / Esplanade Expressway", lat: 1.2834, lon: 103.8607, bearing: 120, lanes: 6, limit: 70, auth: "LTA-DEMO-CORRIDOR" },
    { id: "GLB-DXB-01", region: "global", city: "Dubai", country: "UAE", name: "Sheikh Zayed Rd / Downtown Interchange", lat: 25.1972, lon: 55.2744, bearing: 230, lanes: 12, limit: 100, auth: "RTA-DEMO-CORRIDOR" },
    { id: "GLB-SYD-01", region: "global", city: "Sydney", country: "Australia", name: "Sydney Harbour Bridge South Pylon", lat: -33.8523, lon: 151.2108, bearing: 15, lanes: 8, limit: 70, auth: "TFNSW-DEMO-CORRIDOR" },
    { id: "GLB-FRA-01", region: "global", city: "Frankfurt", country: "Germany", name: "Mainhattan / A5 Autobahn Corridor", lat: 50.1109, lon: 8.6821, bearing: 350, lanes: 6, limit: 100, auth: "HES-DEMO-CORRIDOR" },
  ];

  const QUICK_HUBS = [
    { key: "world", label: "World Grid", lat: 20.0, lon: 42.0, zoom: 2 },
    { key: "india", label: "India Primary", lat: 22.5937, lon: 78.9629, zoom: 5 },
    { key: "delhi", label: "Delhi-NCR (GK2)", lat: 28.5417, lon: 77.2387, zoom: 17 },
    { key: "mumbai", label: "Mumbai BKC", lat: 19.0653, lon: 72.8687, zoom: 17 },
    { key: "bengaluru", label: "Bengaluru ORR", lat: 12.9177, lon: 77.6238, zoom: 17 },
    { key: "london", label: "London", lat: 51.5007, lon: -0.1246, zoom: 17 },
    { key: "nyc", label: "New York", lat: 40.7580, lon: -73.9855, zoom: 17 },
    { key: "tokyo", label: "Tokyo", lat: 35.6595, lon: 139.7004, zoom: 17 },
    { key: "dubai", label: "Dubai", lat: 25.1972, lon: 55.2744, zoom: 17 },
    { key: "singapore", label: "Singapore", lat: 1.2834, lon: 103.8607, zoom: 17 },
  ];

  const DEMO_PLATES = {
    "DL3CAX4821": { plate: "DL-3C-AX-4821", desc: "Authorized Corridor ANPR Demo Trace (Outer Ring Rd -> DND Flyway)", nodeId: "IND-DEL-01" },
    "UP16BZ9042": { plate: "UP-16-BZ-9042", desc: "Authorized Corridor ANPR Demo Trace (Noida Sector 18 Arterial)", nodeId: "IND-NOI-02" },
    "MH02DN7711": { plate: "MH-02-DN-7711", desc: "Authorized Corridor ANPR Demo Trace (Bandra-Worli / BKC)", nodeId: "IND-MUM-01" },
  };

  let geMap = null;
  let geLayerGroup = null;
  let geLockGroup = null;
  let geMosaicRaf = null;
  let activeTarget = {
    label: "Outer Ring Rd / Greater Kailash-2, New Delhi",
    lat: 28.5417,
    lon: 77.2387,
    stage: "LOCKED (INDIA PRIMARY GRID)",
    nearest: [],
    handoffIdx: 0,
  };

  function esc(s) {
    return window.escapeHtml ? window.escapeHtml(s) : String(s || "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[m]));
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findNearestNodes(lat, lon, count) {
    return GODS_EYE_NODES.map((n) => Object.assign({}, n, { distKm: haversineKm(lat, lon, n.lat, n.lon) }))
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, count || 3);
  }

  function stopMosaic() {
    if (geMosaicRaf) {
      cancelAnimationFrame(geMosaicRaf);
      geMosaicRaf = null;
    }
  }

  function renderMosaicCanvases() {
    stopMosaic();
    const canvases = Array.from(document.querySelectorAll(".ge-mosaic-cv"));
    if (!canvases.length) return;
    const t0 = performance.now();
    function tick(now) {
      const t = (now - t0) / 1000;
      const clock = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }) + " IST";
      canvases.forEach((cv, idx) => {
        const ctx = cv.getContext("2d");
        if (!ctx) return;
        const w = cv.width, h = cv.height;
        const isLocked = cv.getAttribute("data-locked") === "1";
        ctx.fillStyle = "#040a17";
        ctx.fillRect(0, 0, w, h);
        // Tactical grid + perspective road
        ctx.fillStyle = "#0d1b33";
        ctx.beginPath();
        ctx.moveTo(w * 0.34, 24);
        ctx.lineTo(w * 0.66, 24);
        ctx.lineTo(w * 0.96, h);
        ctx.lineTo(w * 0.04, h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = isLocked ? "rgba(56,189,248,0.55)" : "rgba(148,163,184,0.3)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([7, 7]);
        ctx.lineDashOffset = -(t * 32) % 14;
        [0.46, 0.54].forEach((rx) => {
          ctx.beginPath();
          ctx.moveTo(w * rx, 24);
          ctx.lineTo(w * (rx + (rx - 0.5) * 2.6), h);
          ctx.stroke();
        });
        ctx.setLineDash([]);
        // Moving tracked vehicles
        for (let v = 0; v < 2; v++) {
          const ph = (t * (0.24 + v * 0.08) + idx * 0.37 + v * 0.41) % 1;
          const y = 34 + ph * (h - 52);
          const x = w * 0.5 + (v === 0 ? -0.14 : 0.14) * w * (0.3 + ph * 0.7);
          const bw = 14 + ph * 24, bh = 9 + ph * 14;
          ctx.strokeStyle = isLocked && v === 0 ? "#10b981" : "#38bdf8";
          ctx.lineWidth = 1.4;
          ctx.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
          ctx.fillStyle = "rgba(56,189,248,0.22)";
          ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
          ctx.fillStyle = "#e2e8f0";
          ctx.font = "9px monospace";
          ctx.fillText(isLocked && v === 0 ? "CORRIDOR LOCK" : `TRK-${idx + 1}${v + 1}`, x - bw / 2, y - bh / 2 - 4);
        }
        // Crosshair reticle
        ctx.strokeStyle = isLocked ? "rgba(16,185,129,0.7)" : "rgba(56,189,248,0.4)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 22 + Math.sin(t * 3 + idx) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = isLocked ? "#34d399" : "#7dd3fc";
        ctx.font = "9.5px monospace";
        ctx.fillText(`SIM HUD | ${clock}`, 8, h - 8);
      });
      geMosaicRaf = requestAnimationFrame(tick);
    }
    geMosaicRaf = requestAnimationFrame(tick);
  }

  function drawGlobalNodesOnMap() {
    if (!geMap || typeof L === "undefined") return;
    if (geLayerGroup) { geMap.removeLayer(geLayerGroup); }
    geLayerGroup = L.layerGroup().addTo(geMap);
    GODS_EYE_NODES.forEach((n) => {
      const col = n.region === "india" ? "#38bdf8" : "#a78bfa";
      L.circleMarker([n.lat, n.lon], {
        radius: n.region === "india" ? 7 : 6,
        color: "#ffffff",
        weight: 1.5,
        fillColor: col,
        fillOpacity: 0.9,
      }).addTo(geLayerGroup).bindPopup(
        `<strong>${esc(n.id)}: ${esc(n.name)}</strong><br/>` +
        `<span style="font-size:11px;color:#64748b;">${esc(n.city)}, ${esc(n.country)} | Auth: ${esc(n.auth)}</span>` +
        `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;">` +
        `<button class="btn btn-primary btn-sm" onclick="window.GodsEye.lockCoordinates(${n.lat},${n.lon},'${esc(n.name).replace(/'/g, "")}',19)">Triangulate &amp; Lock</button>` +
        `<button class="btn btn-sm" onclick="openEmbeddedStreetView(${n.lat},${n.lon},'${esc(n.name).replace(/'/g, "")}')">Real Street View 360</button></div>`
      );
    });
  }

  function drawTriangulationOverlay(lat, lon, nearest) {
    if (!geMap || typeof L === "undefined") return;
    if (geLockGroup) { geMap.removeLayer(geLockGroup); }
    geLockGroup = L.layerGroup().addTo(geMap);

    // Pulsing target lock rings
    L.circle([lat, lon], { radius: 320, color: "#10b981", weight: 2, dashArray: "6 4", fillColor: "#10b981", fillOpacity: 0.08 }).addTo(geLockGroup);
    L.circle([lat, lon], { radius: 85, color: "#38bdf8", weight: 2, fillColor: "#38bdf8", fillOpacity: 0.16 }).addTo(geLockGroup);

    // Draw triangulation beams from nearest corridor cameras (only if within 50 km so global lines do not clutter)
    (nearest || []).forEach((n, idx) => {
      if (n.distKm <= 50) {
        L.polyline([[n.lat, n.lon], [lat, lon]], {
          color: idx === 0 ? "#10b981" : "#38bdf8",
          weight: idx === 0 ? 2.5 : 1.5,
          dashArray: "5 5",
          opacity: 0.85,
        }).addTo(geLockGroup);
      }
    });
  }

  function renderConsoleUi() {
    const host = document.getElementById("gods-eye-console");
    if (!host) return;
    const nearest = activeTarget.nearest.length ? activeTarget.nearest : findNearestNodes(activeTarget.lat, activeTarget.lon, 3);
    const indiaCount = GODS_EYE_NODES.filter((n) => n.region === "india").length;
    const globalCount = GODS_EYE_NODES.filter((n) => n.region === "global").length;

    host.innerHTML = `
      <div class="card" style="border-color:#0ea5e9;background:linear-gradient(135deg,#040b18,#0b172e);margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <span class="badge badge-info">GOD'S EYE GLOBAL &amp; INDIA COMMAND GRID</span>
            <span class="badge badge-ok" style="margin-left:6px;">${indiaCount} INDIA CORRIDORS + ${globalCount} WORLD HUBS</span>
          </div>
          <span id="ge-stage-badge" class="badge badge-warn">${esc(activeTarget.stage)}</span>
        </div>

        <form onsubmit="window.GodsEye.acquireTarget(event)" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <input id="ge-query-input" type="text" placeholder="Acquire any street, landmark, city worldwide, Camera ID (IND-DEL-01), or Demo Plate (DL-3C-AX-4821)..." style="flex:1;min-width:260px;padding:8px 11px;font-size:12.5px;" />
          <button type="submit" class="btn btn-primary btn-sm">Acquire &amp; Triangulate</button>
          <button type="button" class="btn btn-sm" onclick="window.GodsEye.handoffNext()">Handoff Next Cam -></button>
        </form>

        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px;">
          ${QUICK_HUBS.map((h) => `<button type="button" class="btn btn-sm" onclick="window.GodsEye.jumpHub('${h.key}')">${esc(h.label)}</button>`).join("")}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:8px;">
          ${nearest.map((n, idx) => {
            const isPrimary = idx === (activeTarget.handoffIdx % nearest.length);
            return `
              <div style="border:1px solid ${isPrimary ? "#10b981" : "#1e3252"};border-radius:8px;overflow:hidden;background:#030916;">
                <div style="position:relative;">
                  <canvas class="ge-mosaic-cv" data-locked="${isPrimary ? "1" : "0"}" width="320" height="125" style="width:100%;height:125px;display:block;"></canvas>
                  <div style="position:absolute;top:6px;left:6px;right:6px;display:flex;justify-content:space-between;font-size:10px;">
                    <span class="badge ${isPrimary ? "badge-ok" : "badge-info"}">${isPrimary ? "ACTIVE LOCK" : "STANDBY CAM " + (idx + 1)}</span>
                    <code style="background:rgba(3,7,18,0.85);color:#7dd3fc;">${esc(n.id)}</code>
                  </div>
                </div>
                <div style="padding:8px 10px;font-size:11.5px;">
                  <strong style="display:block;color:#f1f5f9;">${esc(n.name)}</strong>
                  <div style="color:var(--muted);margin:2px 0 6px;">${esc(n.city)}, ${esc(n.country)} | ${n.distKm.toFixed(1)} km from lock | ${esc(n.auth)}</div>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm" onclick="window.GodsEye.focusNode('${esc(n.id)}')">Lock Cam</button>
                    <button type="button" class="btn btn-sm" onclick="openEmbeddedStreetView(${n.lat},${n.lon},'${esc(n.name).replace(/'/g, "")}')">360 Street View</button>
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>

        <div style="margin-top:9px;font-size:11px;color:var(--muted);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <span><strong>Active Target:</strong> ${esc(activeTarget.label)} (${activeTarget.lat.toFixed(5)}, ${activeTarget.lon.toFixed(5)})</span>
          <span>Lawful Command Boundary: Authorized corridor feeds &amp; public Street View 360 only. Private devices are never accessed. Enforcement remains human-gated (HTTP 409).</span>
        </div>
      </div>
    `;
    renderMosaicCanvases();
  }

  function lockCoordinates(lat, lon, label, zoom) {
    const la = Number(lat), lo = Number(lon), z = Number(zoom || 18);
    const nearest = findNearestNodes(la, lo, 3);
    activeTarget = {
      label: label || "Selected Target",
      lat: la,
      lon: lo,
      stage: "STAGE 1/3: ORBITAL SWEEP -> TRIANGULATING...",
      nearest,
      handoffIdx: 0,
    };
    renderConsoleUi();

    if (geMap) {
      drawTriangulationOverlay(la, lo, nearest);
      geMap.flyTo([la, lo], z, { duration: 1.15 });
    }
    if (typeof window.openEmbeddedStreetView === "function") {
      window.openEmbeddedStreetView(la, lo, label || "God's Eye Target", 0);
    }
    setTimeout(() => {
      activeTarget.stage = `LOCKED: ${nearest[0].id} (${nearest[0].distKm.toFixed(1)} km) + REAL STREET VIEW 360`;
      const b = document.getElementById("ge-stage-badge");
      if (b) { b.textContent = activeTarget.stage; b.className = "badge badge-ok"; }
    }, 950);
  }

  async function acquireTarget(ev) {
    if (ev) ev.preventDefault();
    const inp = document.getElementById("ge-query-input");
    if (!inp) return;
    const raw = inp.value.trim();
    if (!raw) return;

    // 1. Check direct Camera / Node ID
    const byId = GODS_EYE_NODES.find((n) => n.id.toLowerCase() === raw.toLowerCase() || n.name.toLowerCase().includes(raw.toLowerCase()));
    if (byId) {
      lockCoordinates(byId.lat, byId.lon, `${byId.id} - ${byId.name}`, 19);
      return;
    }

    // 2. Check demo authorized ANPR plate corridor trace
    const cleanPlate = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (DEMO_PLATES[cleanPlate]) {
      const p = DEMO_PLATES[cleanPlate];
      const node = GODS_EYE_NODES.find((n) => n.id === p.nodeId) || GODS_EYE_NODES[0];
      lockCoordinates(node.lat, node.lon, `${p.plate} (${p.desc})`, 19);
      return;
    }

    // 3. Universal India-first + Global geocoding
    const b = document.getElementById("ge-stage-badge");
    if (b) b.textContent = "STAGE 1/3: SCANNING INDIA & GLOBAL COORDINATES...";
    try {
      const expanded = typeof window.expandIndianLocalityQuery === "function" ? window.expandIndianLocalityQuery(raw) : raw;
      let hit = null;
      const resIn = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(expanded)}`);
      const rowsIn = await resIn.json();
      if (rowsIn && rowsIn.length) {
        hit = { lat: Number(rowsIn[0].lat), lon: Number(rowsIn[0].lon), name: rowsIn[0].display_name };
      } else {
        const resG = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(raw)}`);
        const rowsG = await resG.json();
        if (rowsG && rowsG.length) {
          hit = { lat: Number(rowsG[0].lat), lon: Number(rowsG[0].lon), name: rowsG[0].display_name };
        }
      }
      if (hit) {
        lockCoordinates(hit.lat, hit.lon, hit.name.split(",").slice(0, 2).join(", "), 19);
      } else if (b) {
        b.textContent = "TARGET NOT FOUND (TRY CITY OR LANDMARK)";
      }
    } catch {
      if (b) b.textContent = "GEOCODER OFFLINE - USE QUICK HUBS OR NODE IDS";
    }
  }

  function jumpHub(key) {
    const h = QUICK_HUBS.find((x) => x.key === key);
    if (!h) return;
    lockCoordinates(h.lat, h.lon, h.label, h.zoom);
  }

  function focusNode(id) {
    const n = GODS_EYE_NODES.find((x) => x.id === id);
    if (!n) return;
    lockCoordinates(n.lat, n.lon, `${n.id} - ${n.name}`, 19);
  }

  function handoffNext() {
    const nearest = activeTarget.nearest.length ? activeTarget.nearest : findNearestNodes(activeTarget.lat, activeTarget.lon, 3);
    activeTarget.handoffIdx = (activeTarget.handoffIdx + 1) % nearest.length;
    const n = nearest[activeTarget.handoffIdx];
    if (geMap) geMap.flyTo([n.lat, n.lon], 19, { duration: 0.9 });
    if (typeof window.openEmbeddedStreetView === "function") {
      window.openEmbeddedStreetView(n.lat, n.lon, `${n.id} - ${n.name}`, n.bearing || 0);
    }
    activeTarget.stage = `HANDOFF -> ${n.id} (${n.city}, ${n.country})`;
    renderConsoleUi();
  }

  function mount(mapInstance) {
    geMap = mapInstance;
    activeTarget.nearest = findNearestNodes(activeTarget.lat, activeTarget.lon, 3);
    drawGlobalNodesOnMap();
    drawTriangulationOverlay(activeTarget.lat, activeTarget.lon, activeTarget.nearest);
    renderConsoleUi();
  }

  window.GodsEye = {
    mount,
    acquireTarget,
    lockCoordinates,
    jumpHub,
    focusNode,
    handoffNext,
    stopMosaic,
    NODES: GODS_EYE_NODES,
  };
})();
