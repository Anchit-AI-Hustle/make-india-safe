/* Make India Safe - Crime Watch & End-to-End Action Pipeline (Help, Alerts, Fines, e-FIR Cases -> People) */
(function () {
  const CRIME_SCENARIOS = [
    {
      id: "scn_snatch",
      label: "Street Snatching / Assault",
      category_code: "physical_altercation",
      title: "Street Snatching & Physical Altercation (Sector 18 Market)",
      city: "Noida",
      lat: 28.5708,
      lon: 77.3261,
      severity: "critical",
      score: 0.94,
      cue: "High-velocity grab trajectory + pedestrian collapse on Sector 18 arterial cam",
      defaultUnit: { type: "police_prv", callsign: "UP-112-PRV-18" },
      defaultAlert: { title: "Sector 18 Public Safety Alert", body: "Police PRV units dispatched to Sector 18 market corridor. Follow officer directions." },
      defaultFine: { section: "BNS Sec. 285 / Municipal Act", label: "Public Disorder & Obstruction", amount: 2500, recipient: "Suspect Vehicle UP16-XX-4821" },
      defaultCase: { sections: "BNS 2023 Sec. 304 (Snatching), Sec. 115", title: "Street Snatching at Sector 18 Metro", station: "PS Sector 20 Noida", io: "SI Vikram Singh", recipient: "Victim & Accused Notice (Sector 18)" },
    },
    {
      id: "scn_wrongway",
      label: "Wrong-Way Hit & Run",
      category_code: "wrong_way",
      title: "Wrong-Way Driving & Hit-and-Run (DND Flyway Toll)",
      city: "Noida",
      lat: 28.5701,
      lon: 77.3112,
      severity: "critical",
      score: 0.96,
      cue: "Sustained opposing-lane vector at 78 km/h + impact impulse at DND Gantry 04",
      defaultUnit: { type: "ambulance_108", callsign: "UP-108-TRAUMA-04" },
      defaultAlert: { title: "DND Flyway Wrong-Way Hazard Alert", body: "Avoid Lane 1 near DND Toll Plaza. Trauma ambulance and highway patrol en route." },
      defaultFine: { section: "MV Act Sec. 184 (Dangerous Driving)", label: "Wrong-Way Driving on Expressway", amount: 5000, recipient: "Vehicle DL3C-XX-9012 Owner" },
      defaultCase: { sections: "BNS 2023 Sec. 281 (Rash Driving), MV Act Sec. 134", title: "DND Flyway Hit-and-Run Case", station: "PS Phase-1 Noida", io: "Insp. Rajesh Verma", recipient: "Vehicle Owner & Injured Citizen" },
    },
    {
      id: "scn_trespass",
      label: "Night Perimeter Break-In",
      category_code: "perimeter_trespass",
      title: "Restricted Substation Perimeter Break-In (Sector 63)",
      city: "Noida",
      lat: 28.6208,
      lon: 77.3812,
      severity: "high",
      score: 0.91,
      cue: "Human silhouette crossed LWIR restricted fence boundary mask at 02:14 IST",
      defaultUnit: { type: "police_prv", callsign: "UP-112-PRV-63" },
      defaultAlert: { title: "Sector 63 Infrastructure Security Alert", body: "Perimeter response active near Sector 63 Grid Hub. Keep clear of service road." },
      defaultFine: { section: "Electricity Act Sec. 140 / Trespass", label: "Unauthorized Restricted Zone Entry", amount: 3000, recipient: "Trespass Notice Holder" },
      defaultCase: { sections: "BNS 2023 Sec. 329 (Criminal Trespass)", title: "Substation Perimeter Intrusion", station: "PS Sector 63 Noida", io: "SI Meera Nair", recipient: "Facility Custodian & Suspect Notice" },
    },
    {
      id: "scn_redlight",
      label: "Red-Light & Overspeed Violation",
      category_code: "road_crash",
      title: "Signal Jump & High-Speed Near-Miss (Silk Board)",
      city: "Bengaluru",
      lat: 12.9177,
      lon: 77.6238,
      severity: "high",
      score: 0.92,
      cue: "Stop-line crossing during red phase at 84 km/h (limit 50 km/h) with pedestrian near-miss",
      defaultUnit: { type: "traffic_police", callsign: "BLR-TRAFFIC-09" },
      defaultAlert: { title: "Silk Board Junction Enforcement Alert", body: "High-speed traffic enforcement active at Silk Board Flyover approach." },
      defaultFine: { section: "MV Act Sec. 183 / 184", label: "Red-Light Violation & Overspeeding", amount: 2000, recipient: "Vehicle KA01-XX-7744 Owner" },
      defaultCase: { sections: "BNS 2023 Sec. 281 (Endangering Life)", title: "Reckless Driving at Silk Board", station: "Madiwala Traffic PS", io: "ASI Karthik Rao", recipient: "Registered Vehicle Owner" },
    },
    {
      id: "scn_fire",
      label: "Arson / Smoke Ignition",
      category_code: "fire_smoke",
      title: "Suspected Arson / Expanding Smoke Plume (Industrial Area)",
      city: "New Delhi",
      lat: 28.6328,
      lon: 77.2197,
      severity: "critical",
      score: 0.95,
      cue: "LWIR thermal peak > 180 C paired with expanding low-contrast smoke column",
      defaultUnit: { type: "fire_tender", callsign: "DFS-FIRE-101-03" },
      defaultAlert: { title: "Fire & Smoke Evacuation Advisory", body: "Fire tenders dispatched. Evacuate downwind blocks within 1 km immediately." },
      defaultFine: { section: "Environment / Fire Safety Act", label: "Illegal Open Burning & Hazard", amount: 10000, recipient: "Site Occupier Notice" },
      defaultCase: { sections: "BNS 2023 Sec. 326 (Mischief by Fire)", title: "Suspected Arson / Fire Hazard Case", station: "PS Connaught Place", io: "Insp. Anil Kapoor", recipient: "Property Owner & Affected Citizens" },
    },
  ];

  let crimeRaf = null;
  let activeScenarioId = CRIME_SCENARIOS[0].id;
  let selectedIncidentId = null;

  function stopCrimeLoop() {
    if (crimeRaf) {
      cancelAnimationFrame(crimeRaf);
      crimeRaf = null;
    }
  }

  function ensureLocalCollections(demo) {
    if (!Array.isArray(demo.fines)) {
      demo.fines = [
        {
          id: "fin_demo_01",
          incident_id: "inc_demo_02",
          challan_number: "ECH-2026-8412A9",
          offense_section: "MV Act Sec. 184",
          offense_label: "Hazardous Lane Blocking (Demo)",
          amount_inr: 2000,
          recipient_label: "Vehicle KA01-XX-2041 Owner",
          city: "Bengaluru",
          delivery_channel: "sms_and_citizen_portal",
          status: "issued",
          evidence_sha256: "3c11d8a095f44b2e8e71a9c3f1120987ab54c2e198d4a0128f7e6c5b4a3d2e10",
          created_at: "2026-12-24 06:22 IST",
        },
      ];
    }
    if (!Array.isArray(demo.cases)) {
      demo.cases = [
        {
          id: "cas_demo_01",
          incident_id: "inc_demo_02",
          case_number: "EFIR-2026-391B7C",
          legal_sections: "BNS 2023 Sec. 285 (Public Safety Obstruction)",
          case_title: "Underpass Drainage Obstruction Inquiry (Demo)",
          police_station: "Madiwala PS Bengaluru",
          investigating_officer: "SI Kavitha Reddy",
          recipient_label: "Civic Contractor & Affected Citizens",
          city: "Bengaluru",
          bsa_sec63_hash: "9a41e8c075f14b2e8e71a9c3f1120987ab54c2e198d4a0128f7e6c5b4a3d2f88",
          status: "served_to_citizen",
          created_at: "2026-12-24 06:25 IST",
        },
      ];
    }
    if (!Array.isArray(demo.notifications)) {
      demo.notifications = [
        {
          id: "ntf_demo_01",
          incident_id: "inc_demo_02",
          notif_type: "help_dispatched",
          title: "Help Dispatched: BLR-TRAFFIC-14 (traffic_police)",
          message: "Verified emergency response unit BLR-TRAFFIC-14 is on scene in Bengaluru.",
          city: "Bengaluru",
          recipient_label: "Affected Citizens & Reporter",
          delivery_channel: "sms_push_portal",
          status: "delivered",
          created_at: "2026-12-24 06:20 IST",
        },
        {
          id: "ntf_demo_02",
          incident_id: "inc_demo_02",
          notif_type: "fine_challan",
          title: "e-Challan ECH-2026-8412A9: INR 2000 (MV Act Sec. 184)",
          message: "Official fine notice issued for Hazardous Lane Blocking in Bengaluru. Pay or contest in Citizen Portal.",
          city: "Bengaluru",
          recipient_label: "Vehicle KA01-XX-2041 Owner",
          delivery_channel: "sms_and_citizen_portal",
          status: "delivered",
          created_at: "2026-12-24 06:22 IST",
        },
      ];
    }
    return demo;
  }

  function startCrimeCanvas(scn) {
    stopCrimeLoop();
    const cv = document.getElementById("crime-live-canvas");
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const t0 = performance.now();

    function draw(now) {
      const t = (now - t0) / 1000;
      const w = cv.width;
      const h = cv.height;
      const ist = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }) + " IST";

      ctx.fillStyle = "#050c1a";
      ctx.fillRect(0, 0, w, h);

      // Street / corridor perspective backdrop
      ctx.fillStyle = "#0f1c34";
      ctx.beginPath();
      ctx.moveTo(w * 0.28, 36);
      ctx.lineTo(w * 0.72, 36);
      ctx.lineTo(w * 0.98, h);
      ctx.lineTo(w * 0.02, h);
      ctx.closePath();
      ctx.fill();

      // Sidewalks & storefronts
      ctx.fillStyle = "#182946";
      ctx.fillRect(0, 36, w * 0.28, 22);
      ctx.fillRect(w * 0.72, 36, w * 0.28, 22);

      // Lane markings
      ctx.strokeStyle = "rgba(148,163,184,0.4)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 10]);
      ctx.lineDashOffset = -(t * 32) % 20;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 36);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();
      ctx.setLineDash([]);

      // Scenario-specific crime visualization
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      if (scn.id === "scn_snatch") {
        // Victim pedestrian & snatching motorbike trajectory
        const vx = w * 0.34;
        const vy = h * 0.62;
        const sx = w * (0.28 + ((t * 0.28) % 0.52));
        const sy = h * (0.64 - Math.sin(((t * 0.28) % 0.52) * Math.PI) * 0.08);
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(vx, vy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f43f5e";
        ctx.fillRect(sx - 18, sy - 10, 36, 20);
        // Red crime detection box
        ctx.strokeStyle = `rgba(244,63,94,${0.55 + pulse * 0.45})`;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sx - 26, sy - 20, 52, 40);
        ctx.fillStyle = "#fda4af";
        ctx.font = "bold 11px monospace";
        ctx.fillText(`CRIME CUE: SNATCHING (${Math.round(scn.score * 100)}%)`, sx - 26, sy - 25);
      } else if (scn.id === "scn_wrongway") {
        // Wrong-way vehicle moving UP against traffic
        const yUp = h - 25 - ((t * 95) % (h - 70));
        const xUp = w * 0.41;
        ctx.fillStyle = "rgba(244,63,94,0.45)";
        ctx.fillRect(xUp - 22, yUp - 14, 44, 28);
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(xUp - 26, yUp - 18, 52, 36);
        ctx.fillStyle = "#fda4af";
        ctx.font = "bold 11px monospace";
        ctx.fillText("WRONG-WAY 78 km/h [ALERT]", xUp - 35, yUp - 23);
        // Normal vehicle moving down
        const yDn = 50 + ((t * 65) % (h - 70));
        ctx.fillStyle = "rgba(56,189,248,0.4)";
        ctx.fillRect(w * 0.61 - 18, yDn - 12, 36, 24);
      } else if (scn.id === "scn_trespass") {
        // Restricted fence line + intruder crossing
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(w * 0.15, h * 0.48);
        ctx.lineTo(w * 0.85, h * 0.48);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#fde68a";
        ctx.font = "10px monospace";
        ctx.fillText("RESTRICTED PERIMETER BOUNDARY MASK", w * 0.16, h * 0.45);
        const ix = w * 0.52 + Math.sin(t * 1.4) * 35;
        const iy = h * (0.38 + ((t * 0.18) % 0.32));
        ctx.fillStyle = "rgba(244,63,94,0.5)";
        ctx.beginPath();
        ctx.arc(ix, iy, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 2.2;
        ctx.strokeRect(ix - 22, iy - 22, 44, 44);
        ctx.fillStyle = "#fda4af";
        ctx.font = "bold 11px monospace";
        ctx.fillText("PERIMETER BREACH DETECTED", ix - 45, iy - 27);
      } else if (scn.id === "scn_redlight") {
        // Red stop bar + speeding vehicle jumping signal
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(w * 0.25, h * 0.52, w * 0.5, 5);
        const ySp = 45 + ((t * 145) % (h - 65));
        ctx.fillStyle = "rgba(245,158,11,0.45)";
        ctx.fillRect(w * 0.55 - 20, ySp - 13, 40, 26);
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 2.2;
        ctx.strokeRect(w * 0.55 - 24, ySp - 17, 48, 34);
        ctx.fillStyle = "#fde68a";
        ctx.font = "bold 11px monospace";
        ctx.fillText("RED-LIGHT JUMP 84 km/h", w * 0.55 - 40, ySp - 22);
      } else {
        // Fire / smoke plume
        const fx = w * 0.5;
        const fy = h * 0.6;
        const rad = 28 + Math.sin(t * 4) * 8;
        const grad = ctx.createRadialGradient(fx, fy, 4, fx, fy, rad * 1.6);
        grad.addColorStop(0, "#fef08a");
        grad.addColorStop(0.45, "rgba(249,115,22,0.85)");
        grad.addColorStop(1, "rgba(244,63,94,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx, fy, rad * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 2.2;
        ctx.strokeRect(fx - 46, fy - 42, 92, 84);
        ctx.fillStyle = "#fda4af";
        ctx.font = "bold 11px monospace";
        ctx.fillText("THERMAL / ARSON PLUME > 180 C", fx - 68, fy - 48);
      }

      // Top HUD bar
      ctx.fillStyle = "rgba(3,7,18,0.82)";
      ctx.fillRect(0, 0, w, 28);
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(14, 14, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "bold 11px monospace";
      ctx.fillText(`CRIME TELEMETRY SIM | ${scn.city.toUpperCase()} | ${ist}`, 26, 18);

      // Bottom HUD bar
      ctx.fillStyle = "rgba(3,7,18,0.82)";
      ctx.fillRect(0, h - 24, w, 24);
      ctx.fillStyle = "#7dd3fc";
      ctx.font = "10.5px monospace";
      ctx.fillText(`GPS ${scn.lat.toFixed(4)}, ${scn.lon.toFixed(4)} | AI CONF ${Math.round(scn.score * 100)}% | HUMAN GATE REQUIRED`, 10, h - 8);

      crimeRaf = requestAnimationFrame(draw);
    }
    crimeRaf = requestAnimationFrame(draw);
  }

  function selectScenario(scnId) {
    activeScenarioId = scnId;
    if (typeof window.render === "function") window.render();
  }

  function selectIncident(incId) {
    selectedIncidentId = incId;
    if (typeof window.render === "function") window.render();
  }

  async function captureLiveCrime() {
    const scn = CRIME_SCENARIOS.find((s) => s.id === activeScenarioId) || CRIME_SCENARIOS[0];
    const payload = {
      source_type: "camera_cv",
      source_id: "cam_live_" + scn.id,
      category_code: scn.category_code,
      title: scn.title,
      city: scn.city,
      lat: scn.lat,
      lon: scn.lon,
      observed_sensor_cue: scn.cue,
      ai_triage_score: scn.score,
      severity: scn.severity,
      evidence_summary: "Captured directly from Live Crime Telemetry Monitor for officer verification",
    };
    if (!window.isLocalMode()) {
      try {
        const res = await window.apiFetch("/api/admin/incidents", { method: "POST", body: JSON.stringify(payload) });
        selectedIncidentId = res.id;
        window.render();
        return;
      } catch {
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const id = "inc_crm_" + Date.now().toString().slice(-5);
    const hash = await window.computeSha256Hex(id + ":" + payload.title + ":" + payload.observed_sensor_cue);
    demo.incidents.unshift(Object.assign({
      id,
      verification_status: "pending_human_verification",
      public_approved: false,
      status: "open",
      evidence_sha256: hash,
    }, payload));
    demo.audit_logs.unshift({
      action: "CRIME_CUE_CAPTURED",
      actor_role: (window.state.user && window.state.user.role) || "national_commander",
      detail: payload.title,
      entry_hash: hash.slice(0, 32),
    });
    window.saveDemoState(demo);
    selectedIncidentId = id;
    window.render();
  }

  async function dispatchHelpAction(ev) {
    ev.preventDefault();
    const incId = document.getElementById("ca-inc-id").value;
    const unit_type = document.getElementById("ca-unit-type").value;
    const unit_callsign = document.getElementById("ca-callsign").value.trim();
    const notes = document.getElementById("ca-help-notes").value.trim() || "Dispatched from Crime & Action Hub";
    if (!window.isLocalMode()) {
      try {
        await window.apiFetch("/api/admin/dispatch", { method: "POST", body: JSON.stringify({ incident_id: incId, unit_type, unit_callsign, notes }) });
        window.render();
        return;
      } catch (e) {
        if (e.status === 409) { window.alert(e.message); return; }
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const inc = demo.incidents.find((i) => i.id === incId);
    if (!inc || inc.verification_status !== "verified") {
      window.alert("Human verification is mandatory before dispatching responder units.");
      return;
    }
    const did = "dsp_" + Date.now().toString().slice(-5);
    demo.dispatches.unshift({ id: did, incident_id: incId, unit_type, unit_callsign, status: "dispatched", updated_at: new Date().toLocaleString() });
    demo.notifications.unshift({
      id: "ntf_" + Date.now().toString().slice(-5),
      incident_id: incId,
      notif_type: "help_dispatched",
      title: `Help Dispatched: ${unit_callsign} (${unit_type})`,
      message: `Verified emergency response unit ${unit_callsign} is en route to ${inc.title} in ${inc.city}.`,
      city: inc.city,
      recipient_label: "Affected Citizens & Reporter",
      delivery_channel: "sms_push_portal",
      status: "delivered",
      created_at: new Date().toLocaleString(),
    });
    window.saveDemoState(demo);
    window.render();
  }

  async function sendAlertAction(ev) {
    ev.preventDefault();
    const city = document.getElementById("ca-alert-city").value.trim() || "Noida";
    const title = document.getElementById("ca-alert-title").value.trim();
    const body = document.getElementById("ca-alert-body").value.trim();
    const radius_km = Number(document.getElementById("ca-alert-rad").value || 5);
    const payload = { city, title, body, advisory_type: "official_advisory", severity: "high", radius_km };
    if (!window.isLocalMode()) {
      try {
        await window.apiFetch("/api/admin/advisories", { method: "POST", body: JSON.stringify(payload) });
        window.render();
        return;
      } catch {
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const aid = "adv_" + Date.now().toString().slice(-5);
    demo.advisories.unshift(Object.assign({ id: aid, created_at: new Date().toLocaleString() }, payload));
    demo.notifications.unshift({
      id: "ntf_" + Date.now().toString().slice(-5),
      incident_id: selectedIncidentId,
      notif_type: "public_alert",
      title,
      message: body,
      city,
      recipient_label: `Citizens in ${city} (${radius_km} km)`,
      delivery_channel: "cell_broadcast_and_portal",
      status: "delivered",
      created_at: new Date().toLocaleString(),
    });
    window.saveDemoState(demo);
    window.render();
  }

  async function issueFineAction(ev) {
    ev.preventDefault();
    const payload = {
      incident_id: document.getElementById("ca-inc-id").value,
      offense_section: document.getElementById("ca-fine-sec").value.trim(),
      offense_label: document.getElementById("ca-fine-lbl").value.trim(),
      amount_inr: Number(document.getElementById("ca-fine-amt").value || 2000),
      recipient_label: document.getElementById("ca-fine-rec").value.trim(),
      recipient_phone: document.getElementById("ca-fine-ph").value.trim() || null,
    };
    if (!window.isLocalMode()) {
      try {
        await window.apiFetch("/api/admin/fines", { method: "POST", body: JSON.stringify(payload) });
        window.render();
        return;
      } catch (e) {
        if (e.status === 409) { window.alert(e.message); return; }
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const inc = demo.incidents.find((i) => i.id === payload.incident_id);
    if (!inc || inc.verification_status !== "verified") {
      window.alert("Human verification is mandatory before issuing an e-Challan fine.");
      return;
    }
    const fid = "fin_" + Date.now().toString().slice(-5);
    const challanNo = "ECH-2026-" + Math.random().toString(16).slice(2, 8).toUpperCase();
    const hash = await window.computeSha256Hex(challanNo + ":" + JSON.stringify(payload));
    demo.fines.unshift(Object.assign({
      id: fid,
      challan_number: challanNo,
      city: inc.city,
      delivery_channel: "sms_and_citizen_portal",
      status: "issued",
      evidence_sha256: hash,
      created_at: new Date().toLocaleString(),
    }, payload));
    demo.notifications.unshift({
      id: "ntf_" + Date.now().toString().slice(-5),
      incident_id: payload.incident_id,
      notif_type: "fine_challan",
      title: `e-Challan ${challanNo}: INR ${payload.amount_inr} (${payload.offense_section})`,
      message: `Official fine notice issued for ${payload.offense_label} in ${inc.city}. Pay or contest directly in Citizen Portal.`,
      city: inc.city,
      recipient_label: payload.recipient_label,
      delivery_channel: "sms_and_citizen_portal",
      status: "delivered",
      created_at: new Date().toLocaleString(),
    });
    demo.audit_logs.unshift({ action: "FINE_ISSUED", actor_role: "national_commander", detail: `${challanNo} INR ${payload.amount_inr} -> ${payload.recipient_label}`, entry_hash: hash.slice(0, 32) });
    window.saveDemoState(demo);
    window.render();
  }

  async function fileCaseAction(ev) {
    ev.preventDefault();
    const payload = {
      incident_id: document.getElementById("ca-inc-id").value,
      legal_sections: document.getElementById("ca-case-sec").value.trim(),
      case_title: document.getElementById("ca-case-title").value.trim(),
      police_station: document.getElementById("ca-case-ps").value.trim(),
      investigating_officer: document.getElementById("ca-case-io").value.trim(),
      recipient_label: document.getElementById("ca-case-rec").value.trim(),
      recipient_phone: document.getElementById("ca-case-ph").value.trim() || null,
    };
    if (!window.isLocalMode()) {
      try {
        await window.apiFetch("/api/admin/cases", { method: "POST", body: JSON.stringify(payload) });
        window.render();
        return;
      } catch (e) {
        if (e.status === 409) { window.alert(e.message); return; }
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const inc = demo.incidents.find((i) => i.id === payload.incident_id);
    if (!inc || inc.verification_status !== "verified") {
      window.alert("Human verification is mandatory before filing an official case / e-FIR.");
      return;
    }
    const cid = "cas_" + Date.now().toString().slice(-5);
    const caseNo = "EFIR-2026-" + Math.random().toString(16).slice(2, 8).toUpperCase();
    const bsaHash = await window.computeSha256Hex(caseNo + ":" + JSON.stringify(payload));
    demo.cases.unshift(Object.assign({
      id: cid,
      case_number: caseNo,
      city: inc.city,
      bsa_sec63_hash: bsaHash,
      status: "served_to_citizen",
      created_at: new Date().toLocaleString(),
    }, payload));
    demo.evidence.unshift({ id: "ev_" + Date.now().toString().slice(-5), incident_id: payload.incident_id, sha256_hash: bsaHash, bsa_sec63_status: "Case Packet Sealed (BSA Sec. 63)", created_at: new Date().toLocaleString() });
    demo.notifications.unshift({
      id: "ntf_" + Date.now().toString().slice(-5),
      incident_id: payload.incident_id,
      notif_type: "case_efir",
      title: `Official Case ${caseNo} Filed (${payload.legal_sections})`,
      message: `Case '${payload.case_title}' registered at ${payload.police_station} (IO: ${payload.investigating_officer}). BSA 2023 Sec. 63 evidence sealed and served.`,
      city: inc.city,
      recipient_label: payload.recipient_label,
      delivery_channel: "sms_email_and_citizen_portal",
      status: "delivered",
      created_at: new Date().toLocaleString(),
    });
    demo.audit_logs.unshift({ action: "LEGAL_CASE_FILED", actor_role: "national_commander", detail: `${caseNo} at ${payload.police_station}`, entry_hash: bsaHash.slice(0, 32) });
    window.saveDemoState(demo);
    window.render();
  }

  async function renderAdminCrimeHub(main) {
    const demo = ensureLocalCollections(window.getDemoState());
    let incidents = demo.incidents;
    let dispatches = demo.dispatches;
    let fines = demo.fines;
    let cases = demo.cases;
    let notifications = demo.notifications;

    if (!window.isLocalMode()) {
      try {
        const [iRes, dRes, fRes, cRes, nRes] = await Promise.all([
          window.apiFetch("/api/admin/incidents"),
          window.apiFetch("/api/admin/dispatch"),
          window.apiFetch("/api/admin/fines"),
          window.apiFetch("/api/admin/cases"),
          window.apiFetch("/api/admin/notifications"),
        ]);
        incidents = iRes.incidents || incidents;
        dispatches = dRes.dispatches || dispatches;
        fines = fRes.fines || fines;
        cases = cRes.cases || cases;
        notifications = nRes.notifications || notifications;
      } catch {
        window.updateConnPill(false);
      }
    }

    const scn = CRIME_SCENARIOS.find((s) => s.id === activeScenarioId) || CRIME_SCENARIOS[0];
    if (!selectedIncidentId && incidents.length) selectedIncidentId = incidents[0].id;
    const activeInc = incidents.find((i) => i.id === selectedIncidentId) || incidents[0] || null;
    const isVerified = activeInc && activeInc.verification_status === "verified";
    const incDispatches = activeInc ? dispatches.filter((d) => d.incident_id === activeInc.id) : [];
    const incFines = activeInc ? fines.filter((f) => f.incident_id === activeInc.id) : [];
    const incCases = activeInc ? cases.filter((c) => c.incident_id === activeInc.id) : [];

    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Live Crime Watch &amp; End-to-End Action Pipeline</h1>
          <p class="page-sub">Observe live crime telemetry, verify via Human Gate, dispatch help, broadcast alerts, issue e-Challan fines, and file BSA 2023 Sec. 63 e-FIR cases directly to people.</p>
        </div>
        <button class="btn btn-primary btn-sm" onclick="window.switchPortal('citizen');window.switchTab('notices');">View Citizen Received Notices</button>
      </div>
      ${window.localBannerHtml()}

      <div class="grid-2" style="margin-bottom:14px;">
        <div class="card" style="margin-bottom:0;">
          <div class="card-title">
            <span>1. Live Crime Detection Feed (Real-Time Telemetry)</span>
            <span class="badge badge-danger">ACTIVE CUE</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
            ${CRIME_SCENARIOS.map((s) => `<button type="button" class="btn btn-sm ${s.id === scn.id ? "btn-primary" : ""}" onclick="window.CrimeHub.selectScenario('${s.id}')">${window.escapeHtml(s.label)}</button>`).join("")}
          </div>
          <canvas id="crime-live-canvas" width="540" height="235" style="width:100%;height:235px;border-radius:10px;border:1px solid #1e3252;display:block;"></canvas>
          <div style="margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(15,28,52,0.85);border:1px solid ${scn.severity === "critical" ? "#f43f5e" : "#f59e0b"};font-size:12px;line-height:1.5;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <strong style="color:var(--text);">Automated Forensic Analysis &amp; Judgement</strong>
              <span class="badge ${scn.severity === "critical" ? "badge-danger" : "badge-warn"}">${window.escapeHtml(scn.severity.toUpperCase())} - HUMAN GATE REQUIRED</span>
            </div>
            <div><strong style="color:#7dd3fc;">Observable Cue:</strong> ${window.escapeHtml(scn.cue)}</div>
            <div style="margin-top:3px;"><strong style="color:#7dd3fc;">AI Confidence:</strong> ${Math.round(scn.score * 100)}% | <strong style="color:#7dd3fc;">Recommended Unit:</strong> ${window.escapeHtml(scn.defaultUnit.callsign)} (${window.escapeHtml(scn.defaultUnit.type)})</div>
            <div style="margin-top:3px;"><strong style="color:#7dd3fc;">Applicable Law:</strong> ${window.escapeHtml(scn.defaultCase.sections)} | ${window.escapeHtml(scn.defaultFine.section)}</div>
            <div style="margin-top:3px;color:var(--muted);">Policy Verdict: Auto-dispatch, e-Challan fines, and e-FIR filing remain hard-blocked (HTTP 409) until a duty officer verifies this cue.</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button type="button" class="btn btn-danger btn-sm" onclick="window.CrimeHub.captureLiveCrime()">Capture Crime &amp; Queue to Verification Gate</button>
            <button type="button" class="btn btn-sm" onclick="window.jumpMapToCamera(${scn.lat}, ${scn.lon})">Zoom Crime Street (z19)</button>
          </div>
        </div>

        <div class="card" style="margin-bottom:0;">
          <div class="card-title">
            <span>2. Active Crime Case &amp; Step-by-Step Progress</span>
            <span class="badge ${isVerified ? "badge-ok" : "badge-warn"}">${isVerified ? "HUMAN VERIFIED" : "AWAITING HUMAN GATE"}</span>
          </div>
          <div style="margin-bottom:10px;">
            <label style="font-size:12px;">Select Active Incident / Crime</label>
            <select id="ca-inc-id" onchange="window.CrimeHub.selectIncident(this.value)">
              ${incidents.map((i) => `<option value="${window.escapeHtml(i.id)}" ${activeInc && i.id === activeInc.id ? "selected" : ""}>[${window.escapeHtml(i.verification_status === "verified" ? "VERIFIED" : "PENDING")}] ${window.escapeHtml(i.title)} (${window.escapeHtml(i.city)})</option>`).join("")}
            </select>
          </div>
          ${activeInc ? `
            <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:12px;text-align:center;font-size:11px;">
              <div style="padding:8px 4px;border-radius:8px;background:rgba(16,185,129,0.16);border:1px solid #10b981;"><strong>Step 1</strong><br/>Detected</div>
              <div style="padding:8px 4px;border-radius:8px;background:${isVerified ? "rgba(16,185,129,0.16);border:1px solid #10b981" : "rgba(245,158,11,0.16);border:1px solid #f59e0b"};"><strong>Step 2</strong><br/>${isVerified ? "Verified" : "Pending Gate"}</div>
              <div style="padding:8px 4px;border-radius:8px;background:${incDispatches.length ? "rgba(16,185,129,0.16);border:1px solid #10b981" : "rgba(148,163,184,0.12);border:1px solid #334155"};"><strong>Step 3</strong><br/>Help (${incDispatches.length})</div>
              <div style="padding:8px 4px;border-radius:8px;background:${incFines.length ? "rgba(16,185,129,0.16);border:1px solid #10b981" : "rgba(148,163,184,0.12);border:1px solid #334155"};"><strong>Step 4</strong><br/>Fines (${incFines.length})</div>
              <div style="padding:8px 4px;border-radius:8px;background:${incCases.length ? "rgba(16,185,129,0.16);border:1px solid #10b981" : "rgba(148,163,184,0.12);border:1px solid #334155"};"><strong>Step 5</strong><br/>e-FIR (${incCases.length})</div>
            </div>
            <div style="font-size:12.5px;line-height:1.5;margin-bottom:12px;">
              <div><strong>City:</strong> ${window.escapeHtml(activeInc.city)} | <strong>AI Score:</strong> ${window.escapeHtml(activeInc.ai_triage_score)}</div>
              <div><strong>Evidence SHA-256:</strong> <code>${window.escapeHtml(String(activeInc.evidence_sha256 || "").slice(0, 24))}...</code></div>
            </div>
            ${!isVerified ? `
              <div style="padding:10px 12px;border-radius:8px;background:rgba(245,158,11,0.14);border:1px solid #f59e0b;margin-bottom:10px;font-size:12.5px;">
                <strong>Mandatory Human Gate:</strong> Verify this crime cue first to unlock Help Dispatch, e-Challan Fines, and Official Case / e-FIR Filing (enforced with HTTP 409 on backend).
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary" onclick="window.verifyIncident('${window.escapeHtml(activeInc.id)}', 'verify')">Verify Crime &amp; Unlock Actions</button>
                <button type="button" class="btn btn-sm" onclick="window.verifyIncident('${window.escapeHtml(activeInc.id)}', 'dismiss')">Dismiss False Positive</button>
              </div>
            ` : `
              <div style="padding:10px 12px;border-radius:8px;background:rgba(16,185,129,0.14);border:1px solid #10b981;font-size:12.5px;">
                <strong>Verified &amp; Unlocked:</strong> Use the 4 direct-action consoles below to send help, broadcast alerts, issue fines, or file an official e-FIR case straight to people.
              </div>
            `}
          ` : `<p style="color:var(--muted);">Capture a live crime cue on the left to start the workflow.</p>`}
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:14px;">
        <div class="card" style="margin-bottom:0;">
          <div class="card-title"><span>Step 3A: Send Out Help (Emergency Dispatch)</span><span class="badge badge-info">112 / 108 / 101</span></div>
          <form class="form-grid" onsubmit="window.CrimeHub.dispatchHelpAction(event)">
            <div><label>Unit Type</label><select id="ca-unit-type"><option value="police_prv" ${scn.defaultUnit.type === "police_prv" ? "selected" : ""}>Police PRV (112)</option><option value="ambulance_108" ${scn.defaultUnit.type === "ambulance_108" ? "selected" : ""}>Trauma Ambulance (108)</option><option value="fire_tender" ${scn.defaultUnit.type === "fire_tender" ? "selected" : ""}>Fire Tender (101)</option><option value="traffic_police" ${scn.defaultUnit.type === "traffic_police" ? "selected" : ""}>Traffic Police</option></select></div>
            <div><label>Unit Callsign</label><input id="ca-callsign" value="${window.escapeHtml(scn.defaultUnit.callsign)}" required /></div>
            <div><label>Dispatch Instructions</label><input id="ca-help-notes" value="Respond immediately and secure scene" /></div>
            <button class="btn btn-primary" type="submit" ${isVerified ? "" : "disabled"}>Send Out Help &amp; Notify People</button>
          </form>
        </div>

        <div class="card" style="margin-bottom:0;">
          <div class="card-title"><span>Step 3B: Send Out Public Alert to People</span><span class="badge badge-warn">Cell Broadcast + App</span></div>
          <form class="form-grid" onsubmit="window.CrimeHub.sendAlertAction(event)">
            <div><label>City / Area</label><input id="ca-alert-city" value="${window.escapeHtml((activeInc && activeInc.city) || scn.city)}" required /></div>
            <div><label>Geo-Fence Radius (km)</label><input id="ca-alert-rad" type="number" value="5" min="1" max="100" required /></div>
            <div><label>Alert Headline</label><input id="ca-alert-title" value="${window.escapeHtml(scn.defaultAlert.title)}" required /></div>
            <div><label>Message to People</label><input id="ca-alert-body" value="${window.escapeHtml(scn.defaultAlert.body)}" required /></div>
            <button class="btn btn-primary" type="submit">Broadcast Alert to People</button>
          </form>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:14px;">
        <div class="card" style="margin-bottom:0;">
          <div class="card-title"><span>Step 4: Issue Official e-Challan Fine Directly to People</span><span class="badge badge-warn">POST /api/admin/fines</span></div>
          <form class="form-grid" onsubmit="window.CrimeHub.issueFineAction(event)">
            <div><label>Law / Act Section</label><input id="ca-fine-sec" value="${window.escapeHtml(scn.defaultFine.section)}" required /></div>
            <div><label>Violation Description</label><input id="ca-fine-lbl" value="${window.escapeHtml(scn.defaultFine.label)}" required /></div>
            <div><label>Fine Amount (INR)</label><input id="ca-fine-amt" type="number" min="100" max="500000" value="${window.escapeHtml(scn.defaultFine.amount)}" required /></div>
            <div><label>Recipient (Person / Vehicle Owner)</label><input id="ca-fine-rec" value="${window.escapeHtml(scn.defaultFine.recipient)}" required /></div>
            <div><label>Recipient Mobile (Optional SMS)</label><input id="ca-fine-ph" placeholder="9876543210" /></div>
            <button class="btn btn-primary" type="submit" ${isVerified ? "" : "disabled"}>Issue e-Challan Fine &amp; Send Notice</button>
          </form>
        </div>

        <div class="card" style="margin-bottom:0;">
          <div class="card-title"><span>Step 5: File Official Case / e-FIR Directly to People</span><span class="badge badge-danger">BSA 2023 Sec. 63</span></div>
          <form class="form-grid" onsubmit="window.CrimeHub.fileCaseAction(event)">
            <div><label>BNS / Legal Sections</label><input id="ca-case-sec" value="${window.escapeHtml(scn.defaultCase.sections)}" required /></div>
            <div><label>Case / e-FIR Title</label><input id="ca-case-title" value="${window.escapeHtml(scn.defaultCase.title)}" required /></div>
            <div><label>Police Station</label><input id="ca-case-ps" value="${window.escapeHtml(scn.defaultCase.station)}" required /></div>
            <div><label>Investigating Officer</label><input id="ca-case-io" value="${window.escapeHtml(scn.defaultCase.io)}" required /></div>
            <div><label>Serve Official Notice To</label><input id="ca-case-rec" value="${window.escapeHtml(scn.defaultCase.recipient)}" required /></div>
            <div><label>Recipient Mobile (Optional SMS)</label><input id="ca-case-ph" placeholder="9876543210" /></div>
            <button class="btn btn-danger" type="submit" ${isVerified ? "" : "disabled"}>File Official Case / e-FIR &amp; Serve People</button>
          </form>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>Direct Deliveries Sent to People (Help ETAs, Alerts, e-Challans &amp; e-FIRs)</span><span class="badge badge-ok">${notifications.length} Delivered</span></div>
        <table>
          <thead><tr><th>Type</th><th>Title &amp; Message</th><th>Recipient</th><th>Channel</th><th>Status</th></tr></thead>
          <tbody>
            ${notifications.length ? notifications.slice(0, 15).map((n) => `
              <tr>
                <td><span class="badge ${n.notif_type === "case_efir" ? "badge-danger" : n.notif_type === "fine_challan" ? "badge-warn" : n.notif_type === "help_dispatched" ? "badge-ok" : "badge-info"}">${window.escapeHtml(n.notif_type)}</span></td>
                <td><strong>${window.escapeHtml(n.title)}</strong><div style="font-size:11.5px;color:var(--muted);">${window.escapeHtml(n.message)}</div></td>
                <td>${window.escapeHtml(n.recipient_label || "Citizens")} (${window.escapeHtml(n.city || "-")})</td>
                <td><code>${window.escapeHtml(n.delivery_channel || "portal")}</code></td>
                <td><span class="badge badge-ok">${window.escapeHtml(n.status || "delivered")}</span></td>
              </tr>
            `).join("") : `<tr><td colspan="5">No citizen deliveries yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    startCrimeCanvas(scn);
  }

  async function citizenRespondFine(fineId, action) {
    const note = action === "contest"
      ? (window.prompt("Enter your reason for contesting this e-Challan:", "Incorrect vehicle identification / requesting review") || "Contested via Citizen Portal")
      : "Paid via Citizen Portal";
    if (!window.isLocalMode()) {
      try {
        await window.apiFetch(`/api/citizen/fines/${fineId}/respond`, { method: "POST", body: JSON.stringify({ action, note }) });
        window.render();
        return;
      } catch {
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const f = demo.fines.find((x) => x.id === fineId);
    if (f) {
      f.status = action === "pay" ? "paid" : "contested";
      f.citizen_note = note;
      window.saveDemoState(demo);
    }
    window.render();
  }

  async function citizenAcknowledgeCase(caseId) {
    if (!window.isLocalMode()) {
      try {
        await window.apiFetch(`/api/citizen/cases/${caseId}/acknowledge`, { method: "POST" });
        window.render();
        return;
      } catch {
        window.updateConnPill(false);
      }
    }
    const demo = ensureLocalCollections(window.getDemoState());
    const c = demo.cases.find((x) => x.id === caseId);
    if (c) {
      c.status = "under_investigation";
      c.acknowledged_at = new Date().toLocaleString();
      window.saveDemoState(demo);
    }
    window.render();
  }

  async function renderCitizenNotices(main) {
    const demo = ensureLocalCollections(window.getDemoState());
    let data = { notifications: demo.notifications, fines: demo.fines, cases: demo.cases };
    if (!window.isLocalMode()) {
      try {
        data = await window.apiFetch("/api/citizen/notices");
      } catch {
        window.updateConnPill(false);
      }
    }
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Direct Citizen Notices: Help ETAs, Alerts, e-Challans &amp; Cases</h1>
          <p class="page-sub">Live notices delivered directly from the National Command Centre. Pay or contest e-Challans and track official e-FIR cases with BSA 2023 Sec. 63 hashes.</p>
        </div>
        <button class="btn btn-sm" onclick="window.switchPortal('admin');window.switchTab('crime-ops');">Back to Command Crime Hub</button>
      </div>
      ${window.localBannerHtml()}

      <div class="card">
        <div class="card-title"><span>Official e-Challan Fines Delivered to People</span><span class="badge badge-warn">${data.fines.length} Challans</span></div>
        <table>
          <thead><tr><th>Challan #</th><th>Offense &amp; City</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${data.fines.length ? data.fines.map((f) => `
              <tr>
                <td><code>${window.escapeHtml(f.challan_number)}</code></td>
                <td><strong>${window.escapeHtml(f.offense_label)}</strong><div style="font-size:11.5px;color:var(--muted);">${window.escapeHtml(f.offense_section)} | ${window.escapeHtml(f.recipient_label)} (${window.escapeHtml(f.city)})</div></td>
                <td><strong>INR ${window.escapeHtml(f.amount_inr)}</strong></td>
                <td><span class="badge ${f.status === "paid" ? "badge-ok" : f.status === "contested" ? "badge-info" : "badge-warn"}">${window.escapeHtml(f.status)}</span></td>
                <td>${f.status === "issued"
                  ? `<button class="btn btn-primary btn-sm" onclick="window.CrimeHub.citizenRespondFine('${window.escapeHtml(f.id)}','pay')">Pay Fine</button> <button class="btn btn-sm" onclick="window.CrimeHub.citizenRespondFine('${window.escapeHtml(f.id)}','contest')">Contest</button>`
                  : `<span style="font-size:12px;color:var(--muted);">${window.escapeHtml(f.citizen_note || "Updated")}</span>`}</td>
              </tr>
            `).join("") : `<tr><td colspan="5">No fines issued yet.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="card">
        <div class="card-title"><span>Official Cases / e-FIR Notices Served (BSA 2023 Sec. 63)</span><span class="badge badge-danger">${data.cases.length} Cases</span></div>
        <table>
          <thead><tr><th>Case / e-FIR #</th><th>Case Details &amp; Police Station</th><th>BSA Sec. 63 Hash</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${data.cases.length ? data.cases.map((c) => `
              <tr>
                <td><code>${window.escapeHtml(c.case_number)}</code></td>
                <td><strong>${window.escapeHtml(c.case_title)}</strong><div style="font-size:11.5px;color:var(--muted);">${window.escapeHtml(c.legal_sections)} | ${window.escapeHtml(c.police_station)} (IO: ${window.escapeHtml(c.investigating_officer)})</div></td>
                <td><code>${window.escapeHtml(String(c.bsa_sec63_hash || "").slice(0, 16))}...</code></td>
                <td><span class="badge ${c.status === "under_investigation" ? "badge-ok" : "badge-danger"}">${window.escapeHtml(c.status)}</span></td>
                <td>${c.status === "served_to_citizen" || c.status === "filed"
                  ? `<button class="btn btn-primary btn-sm" onclick="window.CrimeHub.citizenAcknowledgeCase('${window.escapeHtml(c.id)}')">Acknowledge Notice</button>`
                  : `<span class="badge badge-ok">Acknowledged</span>`}</td>
              </tr>
            `).join("") : `<tr><td colspan="5">No official cases served yet.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="card">
        <div class="card-title"><span>Live Help Dispatch &amp; Public Safety Alerts Received</span><span class="badge badge-info">${data.notifications.length} Updates</span></div>
        ${data.notifications.length ? data.notifications.map((n) => `
          <div style="padding:10px 0;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div>
              <span class="badge ${n.notif_type === "case_efir" ? "badge-danger" : n.notif_type === "fine_challan" ? "badge-warn" : n.notif_type === "help_dispatched" ? "badge-ok" : "badge-info"}">${window.escapeHtml(n.notif_type)}</span>
              <strong style="margin-left:6px;">${window.escapeHtml(n.title)}</strong>
              <div style="font-size:12.5px;color:var(--muted);margin-top:3px;">${window.escapeHtml(n.message)}</div>
            </div>
            <div style="font-size:11.5px;color:var(--muted);">${window.escapeHtml(n.city || "")}<br/><code>${window.escapeHtml(n.delivery_channel || "portal")}</code></div>
          </div>
        `).join("") : `<p style="color:var(--muted);">No direct citizen notices yet.</p>`}
      </div>
    `;
  }

  window.CrimeHub = {
    stopCrimeLoop,
    selectScenario,
    selectIncident,
    captureLiveCrime,
    dispatchHelpAction,
    sendAlertAction,
    issueFineAction,
    fileCaseAction,
    renderAdminCrimeHub,
    renderCitizenNotices,
    citizenRespondFine,
    citizenAcknowledgeCase,
  };
})();
