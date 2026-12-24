/* RoadLens Surveillance Engine merged natively into Make India Safe Command Centre */
(function () {
  var crashRaf = null;
  var crashChart = null;
  var xrayChart = null;
  var fixChart = null;

  var crashState = {
    scnKey: "signal",
    t: 0,
    playing: false,
    rate: 1,
    showOverlay: true,
    lastTs: 0,
  };

  var xrayInputs = {
    dailyVehicles: 100000,
    flagPct: 1.5,
    falseAlarmPct: 1.0,
    portalRateHr: 120,
  };

  var fixState = {
    cat: "all",
    selectedId: "GS-NCR-01",
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function destroyCharts() {
    if (crashRaf) { cancelAnimationFrame(crashRaf); crashRaf = null; }
    if (xrayChart) { xrayChart.destroy(); xrayChart = null; }
    if (fixChart) { fixChart.destroy(); fixChart = null; }
  }

  function fovPolygon(lat, lng, bearingDeg, distKm, halfAngleDeg) {
    var pts = [[lat, lng]];
    var R = 6371;
    var lat1 = (lat * Math.PI) / 180;
    var lon1 = (lng * Math.PI) / 180;
    for (var a = bearingDeg - halfAngleDeg; a <= bearingDeg + halfAngleDeg; a += 7) {
      var brg = (a * Math.PI) / 180;
      var lat2 = Math.asin(Math.sin(lat1) * Math.cos(distKm / R) + Math.cos(lat1) * Math.sin(distKm / R) * Math.cos(brg));
      var lon2 = lon1 + Math.atan2(Math.sin(brg) * Math.sin(distKm / R) * Math.cos(lat1), Math.cos(distKm / R) - Math.sin(lat1) * Math.sin(lat2));
      pts.push([(lat2 * 180) / Math.PI, (lon2 * 180) / Math.PI]);
    }
    pts.push([lat, lng]);
    return pts;
  }

  function renderMapOverlays(map, appState) {
    if (!window.RL || typeof L === "undefined") return;
    var RL = window.RL;
    var layers = appState.mapLayers || { cameras: true, greyspots: true, bays: true, benchmarks: true, corridors: true };

    if (layers.corridors !== false) {
      Object.keys(RL.CORRIDORS || {}).forEach(function (key) {
        var pts = RL.CORRIDORS[key];
        var meta = (RL.CORRIDOR_META && RL.CORRIDOR_META[key]) || { name: key, color: "#38bdf8" };
        L.polyline(pts, { color: meta.color || "#38bdf8", weight: 4, opacity: 0.78 })
          .addTo(map)
          .bindPopup("<strong>Corridor: " + esc(meta.name) + "</strong><br/>Road geometry &copy; OpenStreetMap contributors");
      });
    }

    (RL.NODES || []).forEach(function (n) {
      if (n.kind === "camera" && layers.cameras === false) return;
      if (n.kind === "greyspot" && layers.greyspots === false) return;
      if (n.kind === "bay" && layers.bays === false) return;
      if (n.kind === "benchmark" && layers.benchmarks === false) return;

      if (n.kind === "camera") {
        var poly = fovPolygon(n.lat, n.lng, n.bearing || 90, 0.45, 35);
        L.polygon(poly, { color: "#38bdf8", weight: 1, fillColor: "#38bdf8", fillOpacity: 0.16 }).addTo(map);
        var svUrl = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + n.lat + "," + n.lng;
        L.circleMarker([n.lat, n.lng], { radius: 6, color: "#ffffff", weight: 1.5, fillColor: "#38bdf8", fillOpacity: 0.95 })
          .addTo(map)
          .bindPopup(
            "<strong>" + esc(n.name) + "</strong> (<code>" + esc(n.id) + "</code>)<br/>" +
            "Sensor: " + esc(n.sensor) + "<br/>" +
            "Simulated Risk Score: <strong>" + esc(n.risk) + "/100</strong> | Speed Limit: " + esc(n.limit) + " km/h<br/>" +
            "<div style='display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;'>" +
            "<button class='btn btn-primary btn-sm' onclick=\"openCameraLiveView('" + esc(n.id) + "')\">Live CCTV View</button>" +
            "<button class='btn btn-sm' onclick='zoomToStreet(" + n.lat + "," + n.lng + ")'>Zoom Street (z19)</button>" +
            "<a class='btn btn-sm' href='" + svUrl + "' target='_blank' rel='noopener' style='text-decoration:none;'>Street View 360</a>" +
            "<button class='btn btn-sm' onclick=\"window.RLModules.openScenario('" + esc(n.scenario || "cutin") + "')\">Crash Replay</button>" +
            "</div>"
          );
      } else if (n.kind === "greyspot") {
        var gSv = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + n.lat + "," + n.lng;
        L.circleMarker([n.lat, n.lng], { radius: 8, color: "#fef3c7", weight: 2, fillColor: "#f59e0b", fillOpacity: 0.92 })
          .addTo(map)
          .bindPopup(
            "<strong>Greyspot: " + esc(n.name) + "</strong> (<code>" + esc(n.id) + "</code>)<br/>" +
            "Near-misses/mo (sim): <strong>" + esc(n.near) + "</strong> | Risk: " + esc(n.risk) + "/100<br/>" +
            "Pattern: " + esc(n.pattern) + "<br/>" +
            "Recommended Fix: <em>" + esc(n.fix) + "</em><br/>" +
            "<div style='display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;'>" +
            "<button class='btn btn-sm' onclick='zoomToStreet(" + n.lat + "," + n.lng + ")'>Zoom Street (z19)</button>" +
            "<a class='btn btn-sm' href='" + gSv + "' target='_blank' rel='noopener' style='text-decoration:none;'>Street View 360</a>" +
            "</div>"
          );
      } else if (n.kind === "bay") {
        var bSv = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + n.lat + "," + n.lng;
        L.circleMarker([n.lat, n.lng], { radius: 7, color: "#ffe4e6", weight: 2, fillColor: "#f43f5e", fillOpacity: 0.92 })
          .addTo(map)
          .bindPopup(
            "<strong>Targeted Screening Bay: " + esc(n.name) + "</strong><br/>" +
            esc(n.sensor) + "<br/>" + esc(n.note || "") + "<br/>" +
            "<div style='display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;'>" +
            "<button class='btn btn-sm' onclick='zoomToStreet(" + n.lat + "," + n.lng + ")'>Zoom Street (z19)</button>" +
            "<a class='btn btn-sm' href='" + bSv + "' target='_blank' rel='noopener' style='text-decoration:none;'>Street View 360</a>" +
            "</div>"
          );
      } else if (n.kind === "benchmark") {
        var rSv = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + n.lat + "," + n.lng;
        L.circleMarker([n.lat, n.lng], { radius: 8, color: "#dcfce7", weight: 2, fillColor: "#10b981", fillOpacity: 0.95 })
          .addTo(map)
          .bindPopup(
            "<strong>Verified Benchmark: " + esc(n.name) + "</strong> (" + esc(n.date) + ")<br/>" +
            esc(n.fact) + "<br/>" +
            "<div style='display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;'>" +
            "<button class='btn btn-sm' onclick='zoomToStreet(" + n.lat + "," + n.lng + ")'>Zoom Street (z19)</button>" +
            "<a class='btn btn-sm' href='" + rSv + "' target='_blank' rel='noopener' style='text-decoration:none;'>Street View 360</a>" +
            "</div>"
          );
      }
    });
  }

  function interpSpeed(keyframes, t) {
    if (!keyframes || !keyframes.length) return 0;
    if (t <= keyframes[0][0]) return keyframes[0][1];
    for (var i = 1; i < keyframes.length; i++) {
      if (t <= keyframes[i][0]) {
        var t0 = keyframes[i - 1][0], v0 = keyframes[i - 1][1];
        var t1 = keyframes[i][0], v1 = keyframes[i][1];
        var frac = (t - t0) / Math.max(0.001, t1 - t0);
        return Math.round(v0 + frac * (v1 - v0));
      }
    }
    return keyframes[keyframes.length - 1][1];
  }

  function drawCrashCanvas() {
    var canvas = document.getElementById("rl-sim-canvas");
    if (!canvas || !window.RL) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width, h = canvas.height;
    var scn = window.RL.SCENARIOS[crashState.scnKey] || window.RL.SCENARIOS.signal;
    var t = crashState.t;
    var impact = scn.impact || 4.6;
    var prog = Math.min(1, t / impact);

    ctx.fillStyle = "#070e1c";
    ctx.fillRect(0, 0, w, h);

    // Road geometry
    ctx.fillStyle = "#162238";
    if (scn.type === "junction") {
      ctx.fillRect(0, h * 0.36, w, h * 0.28);
      ctx.fillRect(w * 0.4, 0, w * 0.2, h);
      ctx.strokeStyle = "#f59e0b";
      ctx.setLineDash([12, 10]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5); ctx.lineTo(w * 0.4, h * 0.5);
      ctx.moveTo(w * 0.6, h * 0.5); ctx.lineTo(w, h * 0.5);
      ctx.moveTo(w * 0.5, 0); ctx.lineTo(w * 0.5, h * 0.36);
      ctx.moveTo(w * 0.5, h * 0.64); ctx.lineTo(w * 0.5, h);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillRect(0, h * 0.28, w, h * 0.44);
      ctx.strokeStyle = "#475569";
      ctx.setLineDash([16, 12]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.43); ctx.lineTo(w, h * 0.43);
      ctx.moveTo(0, h * 0.57); ctx.lineTo(w, h * 0.57);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Vehicle positions
    var ax, ay, bx, by, angA = 0, angB = 0;
    if (scn.type === "junction") {
      ax = w * 0.1 + prog * (w * 0.38);
      ay = h * 0.55;
      bx = w * 0.52;
      by = h * 0.08 + prog * (h * 0.44);
      angB = Math.PI / 2;
    } else if (scn.type === "highway") {
      ax = w * 0.1 + prog * (w * 0.46);
      ay = h * 0.5;
      bx = w * 0.16 + prog * (w * 0.44);
      var drift = t > 2.6 ? Math.min(1, (t - 2.6) / 2.2) : 0;
      by = h * 0.35 + drift * (h * 0.15);
      angB = drift > 0 && drift < 1 ? 0.18 : 0;
    } else {
      ax = w * 0.08 + prog * (w * 0.44);
      ay = h * 0.5;
      bx = w * 0.24 + Math.min(1, t / 3.8) * (w * 0.33);
      by = h * 0.5;
    }

    // Camera FoV overlay
    if (crashState.showOverlay) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
      ctx.beginPath();
      ctx.moveTo(ax + 18, ay);
      ctx.lineTo(ax + 125, ay - 34);
      ctx.lineTo(ax + 125, ay + 34);
      ctx.closePath();
      ctx.fill();
    }

    function drawCar(x, y, ang, color, label) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = color;
      ctx.fillRect(-20, -10, 40, 20);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(6, -7, 8, 14);
      ctx.restore();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 11px Inter, sans-serif";
      ctx.fillText(label, x - 22, y - 16);
    }

    drawCar(ax, ay, angA, "#38bdf8", "A (" + interpSpeed(scn.a.v, t) + " km/h)");
    drawCar(bx, by, angB, "#f43f5e", "B (" + interpSpeed(scn.b.v, t) + " km/h)");

    if (t >= impact) {
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc((ax + bx) / 2, (ay + by) / 2, 18 + Math.min(14, (t - impact) * 10), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 12px monospace";
      ctx.fillText("IMPACT AT " + impact.toFixed(1) + "s", (ax + bx) / 2 - 48, (ay + by) / 2 - 26);
    }

    var clockEl = document.getElementById("rl-clock");
    if (clockEl) clockEl.textContent = t.toFixed(1) + "s";
    var scrubEl = document.getElementById("rl-scrub");
    if (scrubEl) scrubEl.value = String(t);
    var vAEl = document.getElementById("rl-va");
    if (vAEl) vAEl.textContent = interpSpeed(scn.a.v, t) + " km/h";
    var vBEl = document.getElementById("rl-vb");
    if (vBEl) vBEl.textContent = interpSpeed(scn.b.v, t) + " km/h";
  }

  function stepCrash(ts) {
    if (!crashState.playing) return;
    if (!crashState.lastTs) crashState.lastTs = ts;
    var dt = ((ts - crashState.lastTs) / 1000) * crashState.rate;
    crashState.lastTs = ts;
    crashState.t = Math.min(8.0, crashState.t + dt);
    drawCrashCanvas();
    if (crashState.t >= 8.0) {
      crashState.playing = false;
      var btn = document.getElementById("rl-play-btn");
      if (btn) btn.textContent = "Play Replay";
      return;
    }
    crashRaf = requestAnimationFrame(stepCrash);
  }

  function renderCrashStudio(mainEl) {
    destroyCharts();
    if (!window.RL) {
      mainEl.innerHTML = "<div class='card'>RoadLens dataset not loaded.</div>";
      return;
    }
    var scns = window.RL.SCENARIOS;
    var scn = scns[crashState.scnKey] || scns.signal;
    var sumA = 0, sumB = 0;
    scn.factors.forEach(function (f) { sumA += f[2]; sumB += f[3]; });

    mainEl.innerHTML =
      "<div class='page-header'><div><h1 class='page-title'>Crash Report Studio (RoadLens Multi-Camera Sync)</h1><p class='page-sub'>Replay multi-camera crash trajectories, inspect observable speed traces, and export BSA 2023 Sec. 63 evidence briefs.</p></div><span class='badge badge-warn'>Interactive Simulation</span></div>" +
      "<div style='display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:14px;'>" +
      Object.keys(scns).map(function (k) {
        var s = scns[k];
        var active = k === crashState.scnKey;
        return "<button class='card' style='margin:0;text-align:left;cursor:pointer;border-color:" + (active ? "var(--primary)" : "var(--border)") + ";background:" + (active ? "var(--primary-soft)" : "var(--surface)") + ";' onclick=\"window.RLModules.selectScenario('" + k + "')\"><strong>" + esc(s.name) + "</strong><div style='font-size:11.5px;color:var(--muted);margin-top:3px;'>" + esc(s.place) + "</div></button>";
      }).join("") +
      "</div>" +
      "<div class='ops-split'>" +
      "  <div class='card' style='margin-bottom:0;'>" +
      "    <canvas id='rl-sim-canvas' width='760' height='360' style='width:100%;height:auto;border-radius:10px;border:1px solid var(--border);display:block;'></canvas>" +
      "    <div style='display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0;'>" +
      "      <div class='kpi-card' style='padding:8px 10px;'><div class='kpi-label'>Vehicle A</div><div class='kpi-val' style='font-size:18px;color:#38bdf8;' id='rl-va'>" + interpSpeed(scn.a.v, crashState.t) + " km/h</div></div>" +
      "      <div class='kpi-card' style='padding:8px 10px;'><div class='kpi-label'>Vehicle B</div><div class='kpi-val' style='font-size:18px;color:#f43f5e;' id='rl-vb'>" + interpSpeed(scn.b.v, crashState.t) + " km/h</div></div>" +
      "      <div class='kpi-card' style='padding:8px 10px;'><div class='kpi-label'>Impact At</div><div class='kpi-val' style='font-size:18px;color:#f59e0b;'>" + scn.impact.toFixed(1) + "s</div></div>" +
      "      <div class='kpi-card' style='padding:8px 10px;'><div class='kpi-label'>Confidence</div><div class='kpi-val' style='font-size:18px;color:#10b981;'>" + scn.confidence + "%</div></div>" +
      "    </div>" +
      "    <div style='display:flex;align-items:center;gap:10px;margin:10px 0;'>" +
      "      <input id='rl-scrub' type='range' min='0' max='8' step='0.05' value='" + crashState.t + "' oninput='window.RLModules.scrub(this.value)' />" +
      "      <strong id='rl-clock' style='min-width:46px;text-align:right;font-family:monospace;'>" + crashState.t.toFixed(1) + "s</strong>" +
      "    </div>" +
      "    <div style='display:flex;gap:8px;flex-wrap:wrap;'>" +
      "      <button id='rl-play-btn' class='btn btn-primary btn-sm' onclick='window.RLModules.togglePlay()'>" + (crashState.playing ? "Pause" : "Play Replay") + "</button>" +
      "      <button class='btn btn-sm' onclick='window.RLModules.resetCrash()'>Reset</button>" +
      "      <button class='btn btn-sm' onclick='window.RLModules.setRate(0.5)'>0.5x</button>" +
      "      <button class='btn btn-sm' onclick='window.RLModules.setRate(1)'>1x</button>" +
      "      <button class='btn btn-sm' onclick='window.RLModules.setRate(2)'>2x</button>" +
      "      <button class='btn btn-sm' onclick='window.RLModules.toggleOverlay()'>" + (crashState.showOverlay ? "Hide" : "Show") + " View Cones</button>" +
      "    </div>" +
      "  </div>" +
      "  <div class='card' style='margin-bottom:0;'>" +
      "    <div class='card-title'><span>Synchronized Event Log</span><code>" + esc(scn.ref) + "</code></div>" +
      "    <p style='font-size:11.5px;color:var(--muted);margin-top:0;'>Tap any timestamp to jump directly to that frame.</p>" +
      "    <div style='display:flex;flex-direction:column;gap:6px;'>" +
      scn.events.map(function (ev) {
        return "<button class='btn btn-sm' style='text-align:left;display:flex;gap:8px;' onclick='window.RLModules.scrub(" + ev[0] + ")'><code>" + ev[0].toFixed(1) + "s</code><span>" + esc(ev[1]) + "</span></button>";
      }).join("") +
      "    </div>" +
      "  </div>" +
      "</div>" +
      "<div class='card'>" +
      "  <div class='card-title'><span>Suggested Illustrative Fault Split (Human Assessor Decides)</span><button class='btn btn-primary btn-sm' onclick='window.RLModules.downloadCrashJson()'>Download BSA Sec. 63 JSON</button></div>" +
      "  <div style='display:flex;height:36px;border-radius:8px;overflow:hidden;font-weight:800;font-size:12.5px;margin-bottom:12px;'>" +
      "    <div style='width:" + sumA + "%;background:#38bdf8;color:#050b16;display:flex;align-items:center;justify-content:center;'>Vehicle A: " + sumA + "%</div>" +
      "    <div style='width:" + sumB + "%;background:#f43f5e;color:#fff;display:flex;align-items:center;justify-content:center;'>Vehicle B: " + sumB + "%</div>" +
      "  </div>" +
      "  <table><thead><tr><th>Factor</th><th>Camera / Trace Evidence</th><th>Weight A</th><th>Weight B</th></tr></thead><tbody>" +
      scn.factors.map(function (f) { return "<tr><td><strong>" + esc(f[0]) + "</strong></td><td>" + esc(f[1]) + "</td><td>" + f[2] + "%</td><td>" + f[3] + "%</td></tr>"; }).join("") +
      "  </tbody></table>" +
      "</div>";

    drawCrashCanvas();
  }

  function renderXraySimulator(containerEl) {
    if (!containerEl || !window.RL) return;
    var RL = window.RL;
    var daily = xrayInputs.dailyVehicles;
    var flagPct = xrayInputs.flagPct;
    var faPct = xrayInputs.falseAlarmPct;
    var rateHr = xrayInputs.portalRateHr;

    var blanketScans = daily;
    var targetedScans = Math.round(daily * (flagPct / 100));
    var blanketFalse = Math.round(daily * (faPct / 100));
    var targetedFalse = Math.round(targetedScans * (faPct / 100));
    var peakHr = Math.round(daily * 0.08);
    var blanketPortals = Math.max(1, Math.ceil(peakHr / rateHr));
    var targetedPortals = Math.max(1, Math.ceil((peakHr * (flagPct / 100)) / rateHr));

    containerEl.innerHTML =
      "<div class='grid-2' style='align-items:center;'>" +
      "  <div class='card' style='margin-bottom:0;'>" +
      "    <div class='card-title'><span>Targeted Screening vs Blanket X-Ray Reality</span><span class='badge badge-info'>RoadLens Engine</span></div>" +
      "    <p style='font-size:13px;color:var(--muted);line-height:1.6;'>Keep X-ray portals strictly for ANPR-flagged high-risk vehicles at toll plazas and borders. Reading existing overhead + dashcam footage solves crashes and road risk without gridlock or commuter radiation exposure.</p>" +
      "    <img src='assets/hero-intersection.webp' alt='Overhead camera vehicle path tracking' style='width:100%;border-radius:10px;border:1px solid var(--border);margin-top:8px;' />" +
      "  </div>" +
      "  <div class='card' style='margin-bottom:0;'>" +
      "    <div class='card-title'><span>Two Ordinary Cameras Synced on One Road Grid</span><span class='badge badge-ok'>Zero New Hardware</span></div>" +
      "    <p style='font-size:13px;color:var(--muted);line-height:1.6;'>Aligning a vehicle dashcam with an overhead junction camera yields exact speed, lane position, and braking distance without new gantries.</p>" +
      "    <img src='assets/camera-sync.webp' alt='Dashcam and overhead camera sync onto one road grid' style='width:100%;border-radius:10px;border:1px solid var(--border);margin-top:8px;' />" +
      "  </div>" +
      "</div>" +
      "<div class='card'>" +
      "  <div class='card-title'><span>Interactive Blanket vs Risk-Based X-Ray Calculator (8% Peak Hour)</span><span class='badge badge-warn'>Live Simulation</span></div>" +
      "  <div class='ops-split'>" +
      "    <div>" +
      "      <div style='margin-bottom:10px;'><label>Daily Corridor Traffic: <strong id='xr-v-lbl'>" + daily.toLocaleString() + "</strong> vehicles</label><input type='range' min='10000' max='250000' step='10000' value='" + daily + "' oninput='window.RLModules.updateXray(\"dailyVehicles\", this.value)' /></div>" +
      "      <div style='margin-bottom:10px;'><label>ANPR Flagged for Secondary Bay: <strong>" + flagPct + "%</strong></label><input type='range' min='0.5' max='10' step='0.5' value='" + flagPct + "' oninput='window.RLModules.updateXray(\"flagPct\", this.value)' /></div>" +
      "      <div style='margin-bottom:10px;'><label>False-Alarm Rate: <strong>" + faPct + "%</strong></label><input type='range' min='0.2' max='3' step='0.2' value='" + faPct + "' oninput='window.RLModules.updateXray(\"falseAlarmPct\", this.value)' /></div>" +
      "      <div style='margin-bottom:10px;'><label>X-Ray Portal Throughput: <strong>" + rateHr + " veh/hr</strong></label><input type='range' min='60' max='200' step='10' value='" + rateHr + "' oninput='window.RLModules.updateXray(\"portalRateHr\", this.value)' /></div>" +
      "      <div class='kpi-strip' style='margin-top:12px;margin-bottom:0;'>" +
      "        <div class='kpi-card' style='--accent-line:#f43f5e;'><div class='kpi-label'>Blanket Portals Needed</div><div class='kpi-val' style='color:#f43f5e;'>" + blanketPortals + "</div></div>" +
      "        <div class='kpi-card' style='--accent-line:#10b981;'><div class='kpi-label'>Targeted Bays Needed</div><div class='kpi-val' style='color:#10b981;'>" + targetedPortals + "</div></div>" +
      "        <div class='kpi-card' style='--accent-line:#f59e0b;'><div class='kpi-label'>Blanket False Stops/Day</div><div class='kpi-val' style='color:#f59e0b;'>" + blanketFalse.toLocaleString() + "</div></div>" +
      "        <div class='kpi-card' style='--accent-line:#38bdf8;'><div class='kpi-label'>Targeted False Stops/Day</div><div class='kpi-val' style='color:#38bdf8;'>" + targetedFalse.toLocaleString() + "</div></div>" +
      "      </div>" +
      "    </div>" +
      "    <div style='height:260px;position:relative;'><canvas id='rl-xray-chart'></canvas></div>" +
      "  </div>" +
      "</div>" +
      "<div class='card'>" +
      "  <div class='card-title'><span>Verified India &amp; Global Benchmarks (Published Evidence)</span></div>" +
      "  <div style='display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;'>" +
      RL.EVIDENCE.map(function (e) {
        return "<div class='kpi-card'><div class='kpi-label'>" + esc(e[0]) + " (" + esc(e[1]) + ")</div><div class='kpi-val' style='font-size:22px;color:var(--primary);'>" + esc(e[2]) + "</div><div style='font-size:12px;color:var(--muted);margin-top:4px;'>" + esc(e[3]) + "</div></div>";
      }).join("") +
      "  </div>" +
      "</div>";

    if (typeof Chart !== "undefined") {
      if (xrayChart) { xrayChart.destroy(); xrayChart = null; }
      var ctx = document.getElementById("rl-xray-chart");
      if (ctx) {
        xrayChart = new Chart(ctx, {
          type: "bar",
          data: {
            labels: ["Scans / Day", "False Stops / Day", "Peak Portals"],
            datasets: [
              { label: "Blanket X-Ray (All Traffic)", data: [blanketScans, blanketFalse, blanketPortals], backgroundColor: "rgba(244, 63, 94, 0.78)" },
              { label: "Risk-Based Targeted Bay", data: [targetedScans, targetedFalse, targetedPortals], backgroundColor: "rgba(16, 185, 129, 0.82)" },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { type: "logarithmic", ticks: { color: "#94a3b8" }, grid: { color: "#1e3252" } }, x: { ticks: { color: "#cbd5e1" }, grid: { display: false } } },
            plugins: { legend: { labels: { color: "#e2e8f0" } } },
          },
        });
      }
    }
  }

  function renderRoadFixesEngine(containerEl) {
    if (!containerEl || !window.RL) return;
    var RL = window.RL;
    var spots = RL.NODES.filter(function (n) { return n.kind === "greyspot" && (fixState.cat === "all" || n.cat === fixState.cat); });
    var sel = spots.find(function (s) { return s.id === fixState.selectedId; }) || spots[0];
    if (sel) fixState.selectedId = sel.id;

    containerEl.innerHTML =
      "<div class='card' style='border-color:var(--ok);background:var(--ok-soft);padding:12px 16px;font-size:13px;'><strong>Verified India Proof (iRASTE Nagpur):</strong> Mapped 33 near-miss greyspots; alert-equipped city buses had <strong>41% fewer accidents</strong> than unequipped buses on the same corridors.</div>" +
      "<div class='layer-pills' style='margin-bottom:12px;'>" +
      Object.keys(RL.CATS).map(function (c) {
        return "<button class='layer-pill " + (fixState.cat === c ? "active" : "") + "' onclick=\"window.RLModules.setFixCat('" + c + "')\">" + esc(RL.CATS[c]) + "</button>";
      }).join("") +
      "</div>" +
      "<div class='ops-split'>" +
      "  <div class='card' style='margin-bottom:0;'>" +
      "    <div class='card-title'><span>India Near-Miss Greyspot Queue (" + spots.length + " Zones)</span></div>" +
      "    <div style='display:flex;flex-direction:column;gap:8px;'>" +
      spots.map(function (s) {
        var active = sel && sel.id === s.id;
        return "<button class='triage-item' style='width:100%;text-align:left;cursor:pointer;border-left-color:" + (active ? "#38bdf8" : "#f59e0b") + ";background:" + (active ? "var(--primary-soft)" : "var(--surface-2)") + ";' onclick=\"window.RLModules.selectFix('" + esc(s.id) + "')\"><div style='display:flex;justify-content:space-between;'><strong>" + esc(s.name) + "</strong><span class='badge badge-warn'>Risk " + s.risk + "</span></div><div style='font-size:11.5px;color:var(--muted);margin-top:3px;'>" + esc(s.near) + " near-misses/mo (sim) | " + esc(s.cat) + "</div></button>";
      }).join("") +
      "    </div>" +
      "  </div>" +
      "  <div class='card' style='margin-bottom:0;'>" +
      (sel
        ? "<div class='card-title'><span>" + esc(sel.name) + " (<code>" + esc(sel.id) + "</code>)</span><span class='badge badge-ok'>Projected -" + (100 - sel.after) + "% Near-Misses</span></div>" +
          "<p style='font-size:13px;color:var(--muted);margin:0 0 6px;'><strong>Observed Hazard Pattern:</strong> " + esc(sel.pattern) + "</p>" +
          "<p style='font-size:13px;margin:0 0 12px;'><strong>Engineering Intervention:</strong> " + esc(sel.fix) + "</p>" +
          "<div style='height:250px;position:relative;'><canvas id='rl-fix-chart'></canvas></div>" +
          "<p style='font-size:11px;color:var(--muted);margin-top:8px;'>Illustrative 90-day before-and-after pilot template (100 = pre-fix baseline average).</p>"
        : "<p>Select a greyspot.</p>") +
      "  </div>" +
      "</div>";

    if (sel && typeof Chart !== "undefined") {
      if (fixChart) { fixChart.destroy(); fixChart = null; }
      var ctx = document.getElementById("rl-fix-chart");
      if (ctx) {
        var a = sel.after || 58;
        fixChart = new Chart(ctx, {
          type: "line",
          data: {
            labels: ["-90d", "-60d", "-30d", "Fix Day", "+30d", "+60d", "+90d"],
            datasets: [{
              label: "Near-Miss Index (100 = Baseline)",
              data: [104, 98, 101, 96, Math.round((100 + a) / 2), a + 3, a],
              borderColor: "#10b981",
              backgroundColor: "rgba(16, 185, 129, 0.18)",
              fill: true,
              tension: 0.3,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { min: 0, max: 120, ticks: { color: "#94a3b8" }, grid: { color: "#1e3252" } }, x: { ticks: { color: "#cbd5e1" }, grid: { color: "#1e3252" } } },
            plugins: { legend: { labels: { color: "#e2e8f0" } } },
          },
        });
      }
    }
  }

  window.RLModules = {
    destroyCharts: destroyCharts,
    renderMapOverlays: renderMapOverlays,
    renderCrashStudio: renderCrashStudio,
    renderXraySimulator: renderXraySimulator,
    renderRoadFixesEngine: renderRoadFixesEngine,
    openScenario: function (k) {
      crashState.scnKey = k;
      crashState.t = 0;
      crashState.playing = false;
      if (typeof switchTab === "function") switchTab("crash-studio");
    },
    selectScenario: function (k) {
      crashState.scnKey = k;
      crashState.t = 0;
      crashState.playing = false;
      renderCrashStudio(document.getElementById("main-content"));
    },
    scrub: function (val) {
      crashState.t = Number(val);
      drawCrashCanvas();
    },
    togglePlay: function () {
      crashState.playing = !crashState.playing;
      if (crashState.t >= 8.0) crashState.t = 0;
      var btn = document.getElementById("rl-play-btn");
      if (btn) btn.textContent = crashState.playing ? "Pause" : "Play Replay";
      if (crashState.playing) {
        crashState.lastTs = 0;
        crashRaf = requestAnimationFrame(stepCrash);
      }
    },
    resetCrash: function () {
      crashState.playing = false;
      crashState.t = 0;
      var btn = document.getElementById("rl-play-btn");
      if (btn) btn.textContent = "Play Replay";
      drawCrashCanvas();
    },
    setRate: function (r) { crashState.rate = r; },
    toggleOverlay: function () { crashState.showOverlay = !crashState.showOverlay; drawCrashCanvas(); },
    downloadCrashJson: function () {
      var scn = window.RL.SCENARIOS[crashState.scnKey];
      var blob = new Blob([JSON.stringify({ standard: "BSA 2023 Section 63 Crash Brief", scenario: scn, exported_at: new Date().toISOString() }, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "crash-brief-" + crashState.scnKey + ".json";
      a.click();
    },
    updateXray: function (key, val) {
      xrayInputs[key] = Number(val);
      renderXraySimulator(document.getElementById("rl-xray-mount"));
    },
    setFixCat: function (c) {
      fixState.cat = c;
      renderRoadFixesEngine(document.getElementById("rl-fixes-mount"));
    },
    selectFix: function (id) {
      fixState.selectedId = id;
      renderRoadFixesEngine(document.getElementById("rl-fixes-mount"));
    },
  };
})();
