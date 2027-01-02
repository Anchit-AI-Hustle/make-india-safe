// Make India Safe - Open Agentic Web site actions (read / write / irreversible).
// Loaded by agent-manifest.json via "actions.module".
// Shares state with the React /agentic-web page via localStorage + CustomEvent("mis-agentic-update").

const STORAGE_KEY = "mis_agentic_companion_v1";

const HELPLINES = [
  { number: "112", service: "National Emergency (Police, Fire, Ambulance - ERSS)" },
  { number: "100", service: "Police" },
  { number: "101", service: "Fire" },
  { number: "108", service: "Ambulance & Trauma Care" },
  { number: "181", service: "Women's Helpline" },
  { number: "1098", service: "Childline" },
  { number: "1033", service: "National Highway Patrol (NHAI)" },
  { number: "1930", service: "National Cyber Crime / Financial Fraud Helpline" },
];

const DEMO_SCENARIOS = [
  {
    id: "womens_sos",
    title: "01. Women's Emergency Assistance",
    flow: "Discreet SOS -> Human Verification -> Trusted Contact -> 112/181 Guidance",
    domain: "womens_safety",
    route: "/playbooks",
  },
  {
    id: "road_accident",
    title: "02. Road Accident Response",
    flow: "Accident Signal -> Corroboration on God's Eye 360 -> 108/1033 & Hospital Discovery",
    domain: "road_crash",
    route: "/gods-eye",
  },
  {
    id: "fire_evacuation",
    title: "03. Fire & Environmental Hazards",
    flow: "Smoke/Thermal Signal -> Validation -> Evacuation Guidance & 101 Escalation",
    domain: "fire_hazard",
    route: "/sensors",
  },
  {
    id: "child_elderly",
    title: "04. Child & Elderly Protection",
    flow: "Welfare Check-In / Missing Alert -> Voluntary Family Coordination -> Verified Assistance",
    domain: "child_elderly",
    route: "/agentic-web",
  },
  {
    id: "crowd_safety",
    title: "05. Crowd & Event Safety",
    flow: "Density Indicators -> Human Verification -> Calm Rerouting & Exit Opening",
    domain: "crowd_safety",
    route: "/behavior-ai",
  },
  {
    id: "infrastructure_hazard",
    title: "06. Public Infrastructure & Civic Care",
    flow: "Citizen Report -> Hazard Verification -> Municipal Referral -> Resolution Tracking",
    domain: "infrastructure_civic",
    route: "/report",
  },
];

const PLAYBOOKS = {
  medical: {
    domain: "medical",
    title: "Medical Collapse / Person Fallen",
    helplines: ["108", "112"],
    rightUseSteps: [
      "Verify whether the person is unresponsive vs resting safely.",
      "Call 108 for an ambulance, and alert the nearest station/campus first-aider.",
      "Keep access lane clear and protect dignity (zero public video sharing).",
    ],
    blockedMisuse: [
      "Never publish footage of an injured or vulnerable person.",
      "Never delay 108 waiting for identity details.",
    ],
    legalBasis: "Good Samaritan protection (MV Act Sec 134A) & Article 21 right to life.",
  },
  road_crash: {
    domain: "road_crash",
    title: "Road Crash, Wrong-Way Vehicle & Highway Obstruction",
    helplines: ["1033", "108", "112"],
    rightUseSteps: [
      "Confirm the hazard with a caller, a patrol or a connected camera. God's Eye and 360 pictures are older and only help you find the spot.",
      "Call 1033 for Highway Patrol and 108 for an ambulance, and give the exact carriageway km stone.",
      "Publish calm geo-rounded driver warning to prevent secondary pileups.",
    ],
    blockedMisuse: [
      "Experimental crash AI never dispatches or issues challans automatically.",
      "No MV Act fine without explicit human verification (HTTP 409 gate).",
    ],
    legalBasis: "MV Act Sec 184 / 177 and BSA Sec 63 SHA-256 still integrity.",
  },
  womens_safety: {
    domain: "womens_safety",
    title: "Women's Safety, Discreet SOS & Public Altercation",
    helplines: ["112", "181"],
    rightUseSteps: [
      "Offer discreet assistance and alert opted-in trusted contacts with visitor consent.",
      "Human operator verifies context and dispatches nearest 112 PCR / Pink Patrol.",
      "Keep survivor identity protected (AES-256-GCM encrypted contact, zero facial ID).",
    ],
    blockedMisuse: [
      "Zero facial recognition or biometric tracking.",
      "Never treat posture/expression cues alone as proof of criminal intent.",
    ],
    legalBasis: "Article 21 privacy proportionality, BNS safety duties, BSA Sec 63.",
  },
  fire_hazard: {
    domain: "fire_hazard",
    title: "Fire, Smoke & Environmental / Cargo Anomaly",
    helplines: ["101", "112"],
    rightUseSteps: [
      "Distinguish real smoke/flame from steam or exhaust.",
      "Advise immediate stair evacuation (stay low, never use lifts) and call 101 / 112.",
      "For cargo X-Ray/thermal cues, conduct lawful human secondary inspection.",
    ],
    blockedMisuse: [
      "No blanket suspicionless X-Ray scanning of people (Article 21 Puttaswamy limit).",
      "Unverified sensor alerts never trigger automated stops.",
    ],
    legalBasis: "Disaster Management Act, Fire SOP, Article 21 proportionality.",
  },
  crowd_safety: {
    domain: "crowd_safety",
    title: "Crowd Surge, Bottleneck & Festival Safety",
    helplines: ["112", "108"],
    rightUseSteps: [
      "Verify density build-up at choke points or stairways.",
      "Open secondary exits and pause upstream entry calmly.",
      "Publish calm verified rerouting notice to stop panic rumours.",
    ],
    blockedMisuse: [
      "Never broadcast unverified alarmist alerts that trigger sudden running.",
      "Never use crowd analytics to identify peaceful attendees.",
    ],
    legalBasis: "NDMA Crowd Management Guidelines.",
  },
  child_elderly: {
    domain: "child_elderly",
    title: "Child & Elderly Protection & Welfare Check-Ins",
    helplines: ["1098", "112", "108"],
    rightUseSteps: [
      "Support voluntary family location/welfare check-ins stored under family control.",
      "If a child or elder is missing or unresponsive, guide immediate 112 / 1098 coordination.",
      "Keep medical notes and contacts private unless explicitly shared.",
    ],
    blockedMisuse: [
      "No covert always-on tracking without explicit consent.",
      "Never expose family contact numbers publicly.",
    ],
    legalBasis: "Voluntary consent, Childline 1098 & 112 ERSS coordination.",
  },
  unattended_bag: {
    domain: "unattended_bag",
    title: "Unattended Bag / Suspicious Object",
    helplines: ["112", "100"],
    rightUseSteps: [
      "Verify owner departure before escalating.",
      "Calmly clear a 50-metre perimeter without touching or moving the item.",
      "Notify 112 / trained security specialists with exact landmark.",
    ],
    blockedMisuse: [
      "Never instruct bystanders to open or move an unattended object.",
      "Never label anyone a criminal from an automated visual cue.",
    ],
    legalBasis: "Transit Security SOP & 112 ERSS.",
  },
  traffic_discipline: {
    domain: "traffic_discipline",
    title: "Blocked Emergency Lanes & Civic Traffic Discipline",
    helplines: ["112", "1033"],
    rightUseSteps: [
      "Dispatch traffic marshal to clear blocked ambulance/fire lanes first.",
      "Issue human-verified MV Act e-Challan with BSA Sec 63 SHA-256 record.",
      "Log recurring bottlenecks for permanent signal/signage engineering fixes.",
    ],
    blockedMisuse: [
      "Zero automated fines without human verification and audit logging.",
    ],
    legalBasis: "Motor Vehicles Act & BSA Sec 63.",
  },
  infrastructure_civic: {
    domain: "infrastructure_civic",
    title: "Flooded Road, Fallen Wire & Municipal Hazards",
    helplines: ["112"],
    rightUseSteps: [
      "Acknowledge citizen report with tracking code (contact AES-256-GCM encrypted).",
      "Route to Municipal / PWD / Electricity crew with SLA timer.",
      "Publish detour/safety warning (do not enter moving water or touch fallen wires).",
    ],
    blockedMisuse: [
      "Never expose citizen reporter phone/email publicly.",
    ],
    legalBasis: "Municipal civic duty & encrypted citizen privacy.",
  },
  cyber_fraud: {
    domain: "cyber_fraud",
    title: "Digital & Financial Safety / Scam Assistance",
    helplines: ["1930", "112"],
    rightUseSteps: [
      "Immediately advise calling 1930 (National Cyber Crime Helpline) or filing at cybercrime.gov.in.",
      "Advise freezing affected bank/UPI account and preserving transaction IDs/screenshots.",
      "Never share OTPs, PINs, or remote-access apps.",
    ],
    blockedMisuse: [
      "Never ask visitors for bank passwords, OTPs, or payment card details.",
    ],
    legalBasis: "I4C National Cyber Crime Reporting Portal & 1930 golden-hour freeze.",
  },
};

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        version: Number(parsed.version || 1),
        activeScenarioId: parsed.activeScenarioId || "womens_sos",
        trustedContacts: Array.isArray(parsed.trustedContacts) ? parsed.trustedContacts : [],
        welfareCheckins: Array.isArray(parsed.welfareCheckins) ? parsed.welfareCheckins : [],
        submittedReports: Array.isArray(parsed.submittedReports) ? parsed.submittedReports : [],
      };
    }
  } catch { /* ignore */ }
  return {
    version: 1,
    activeScenarioId: "womens_sos",
    trustedContacts: [],
    welfareCheckins: [],
    submittedReports: [],
  };
}

function writeStore(next) {
  next.version = (next.version || 1) + 1;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("mis-agentic-update", { detail: next }));
  }
  return next;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function registerActions(actions) {
  actions.register({
    name: "get_safety_network_state",
    description: "Read Make India Safe's Indian emergency helplines, 6 priority end-to-end demo scenarios, current Citizen Safety Companion state (trusted contacts, welfare check-ins, submitted reports), and platform links. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => {
      const st = readStore();
      return {
        platform: "Make India Safe - Open Agentic Safety Network",
        url: "https://make-india-safe.anchit-tandon.com/",
        coreMission: "Detect -> Understand -> Verify -> Assist -> Coordinate -> Prevent",
        helplines: HELPLINES,
        demoScenarios: DEMO_SCENARIOS,
        activeScenarioId: st.activeScenarioId,
        trustedContacts: st.trustedContacts,
        welfareCheckins: st.welfareCheckins,
        submittedReports: st.submittedReports,
        stateVersion: st.version,
        safeguards: {
          facialRecognition: false,
          automatedFinesOrDispatch: false,
          humanVerificationRequired: true,
          rawVideoUploaded: false,
        },
      };
    },
  });

  actions.register({
    name: "get_use_case_playbook",
    description: "Read the verified right-use help steps, blocked misuse guardrails, helplines, and legal basis for a safety domain.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["domain"],
      properties: {
        domain: {
          type: "string",
          enum: Object.keys(PLAYBOOKS),
          description: "Safety domain key.",
        },
      },
    },
    execute: (args) => {
      const pb = PLAYBOOKS[args.domain];
      if (!pb) return { ok: false, reason: "Unknown safety domain." };
      return { ok: true, playbook: pb };
    },
  });

  actions.register({
    name: "select_demo_scenario",
    description: "Switch the visible 6-demo workbench on /agentic-web to one of the 6 priority end-to-end demonstrations.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["scenarioId"],
      properties: {
        scenarioId: {
          type: "string",
          enum: DEMO_SCENARIOS.map((d) => d.id),
          description: "Demo scenario identifier.",
        },
      },
    },
    execute: (args) => {
      const found = DEMO_SCENARIOS.find((d) => d.id === args.scenarioId);
      if (!found) return { ok: false, reason: "Unknown scenarioId." };
      const st = readStore();
      st.activeScenarioId = found.id;
      const saved = writeStore(st);
      return { ok: true, activeScenario: found, stateVersion: saved.version };
    },
  });

  actions.register({
    name: "save_trusted_contact",
    description: "Save an opted-in trusted family or emergency contact locally in the visitor's browser for Citizen Companion & Family Protection (never uploaded to any server).",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "phone", "relation"],
      properties: {
        name: { type: "string", minLength: 2, maxLength: 80 },
        phone: { type: "string", minLength: 6, maxLength: 24 },
        relation: { type: "string", minLength: 2, maxLength: 40 },
      },
    },
    execute: (args) => {
      const st = readStore();
      const entry = {
        id: "TC-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
        name: String(args.name).trim(),
        phone: String(args.phone).trim(),
        relation: String(args.relation).trim(),
        savedAt: new Date().toISOString(),
      };
      st.trustedContacts = [entry, ...st.trustedContacts.slice(0, 9)];
      const saved = writeStore(st);
      return { ok: true, contact: entry, totalTrustedContacts: saved.trustedContacts.length };
    },
  });

  actions.register({
    name: "create_welfare_checkin",
    description: "Record a voluntary family, child, or elderly welfare check-in locally in the browser.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["personName", "location", "status"],
      properties: {
        personName: { type: "string", minLength: 2, maxLength: 80 },
        location: { type: "string", minLength: 2, maxLength: 140 },
        status: { type: "string", enum: ["safe", "needs_callback", "needs_urgent_help"] },
      },
    },
    execute: (args) => {
      const st = readStore();
      const entry = {
        id: "WC-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
        personName: String(args.personName).trim(),
        location: String(args.location).trim(),
        status: args.status,
        at: new Date().toISOString(),
      };
      st.welfareCheckins = [entry, ...st.welfareCheckins.slice(0, 14)];
      const saved = writeStore(st);
      return {
        ok: true,
        checkin: entry,
        guidance: args.status === "needs_urgent_help" ? "Call 112 or 108 immediately for urgent help." : "Welfare check-in recorded locally.",
        stateVersion: saved.version,
      };
    },
  });

  actions.register({
    name: "submit_verified_hazard_report",
    description: "Irreversible action: records a user-confirmed civic hazard or discreet assistance log in this browser, with a SHA-256 that shows later changes. Nothing is sent to an authority. The browser runtime asks the visitor to confirm before this runs.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["category", "place", "description"],
      properties: {
        category: {
          type: "string",
          enum: ["road_obstruction", "fire", "medical", "womens_safety", "crowd_surge", "unattended_object", "cyber_fraud", "other"],
        },
        place: { type: "string", minLength: 2, maxLength: 160 },
        description: { type: "string", minLength: 10, maxLength: 600 },
      },
    },
    execute: async (args) => {
      const st = readStore();
      const now = new Date().toISOString();
      const code = "MIS-OAW-" + crypto.randomUUID().slice(0, 8).toUpperCase();
      const sha256 = await sha256Hex(JSON.stringify({ code, ...args, at: now }));
      const report = {
        code,
        category: args.category,
        place: String(args.place).trim(),
        description: String(args.description).trim(),
        sha256,
        status: "kept_in_this_browser",
        createdAt: now,
      };
      st.submittedReports = [report, ...st.submittedReports.slice(0, 19)];
      writeStore(st);
      return {
        ok: true,
        reportCode: code,
        sha256Certificate: sha256,
        note: "Kept in this browser only. Nobody has been told. To reach the control room use the Report Danger page. In an emergency, call 112.",
      };
    },
  });

  // ---- Dual-Cam Multi-Agent Triage & SPOC Actions (India-only, dual_cam_paired) ----
  const DUAL_KEY = "mis_dualcam_ui_v1";
  const DUAL_RIG = {
    rig_mode: "dual_cam_paired",
    camera_count: 2,
    cameras: ["cam_user_facing", "cam_front_facing"],
    blind_spot_flag: true,
    blind_spots: [
      "Left and right lateral flanks outside lens field of view",
      "Rear 180-degree arc behind the rig or vehicle",
      "Under-desk, under-chassis, and occluded cabin regions",
    ],
    coverage_note: "Two directional cameras only (dual_cam_paired). Not 360-degree coverage.",
    region: "IN",
    region_label: "India only",
  };
  const TRIGGER_MATRIX = [
    { trigger_key: "perimeter_zone_breach", agent: "Seema Prahari (perimeter_threat_agent)", severity: "CRITICAL", helplines_in: ["112", "100"], requires_spoc_approval: true, auto_dispatch: false },
    { trigger_key: "unattended_object_dwell", agent: "Haath Nazar + Seema Prahari", severity: "ELEVATED", helplines_in: ["112", "100"], requires_spoc_approval: true, auto_dispatch: false },
    { trigger_key: "wrong_way_or_signal_violation", agent: "Sadak Sathi (vehicle_compliance_agent)", severity: "CRITICAL", helplines_in: ["1033", "112", "108"], requires_spoc_approval: true, auto_dispatch: false },
    { trigger_key: "suspected_impairment_or_distraction", agent: "Mudra Mitra + Haath Nazar + Sadak Sathi", severity: "ELEVATED", helplines_in: ["108", "112", "1033"], requires_spoc_approval: true, auto_dispatch: false },
    { trigger_key: "posture_fall_or_slump", agent: "Mudra Mitra + Swasthya Sanket", severity: "ELEVATED", helplines_in: ["108", "112"], requires_spoc_approval: true, auto_dispatch: false },
    { trigger_key: "distress_corroborated", agent: "Mudra Mitra + Vaani Sanket", severity: "ELEVATED", helplines_in: ["112", "181", "14416"], requires_spoc_approval: true, auto_dispatch: false },
  ];

  function readDual() {
    try {
      const raw = localStorage.getItem(DUAL_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return {
      cameraView: "paired",
      activeLayers: [
        "body_gesture_agent",
        "hand_object_agent",
        "vehicle_compliance_agent",
        "perimeter_threat_agent",
        "vitals_proxy_agent",
        "speech_lip_anomaly_agent",
      ],
      threshold: 0.5,
      scenarioId: "perimeter_breach",
      rig: DUAL_RIG,
      agentOutputs: [],
      triage: { severity: "LOW", consensus_score: 0, conflict_score: 0, primary_trigger: "routine_monitoring", blind_spot_flag: true, region: "IN", requires_spoc_approval: true, auto_dispatch: false },
      spocQueue: [],
      publishedFeed: [],
    };
  }

  function writeDual(next) {
    try { localStorage.setItem(DUAL_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mis-dualcam-update", { detail: next }));
    }
    return next;
  }

  actions.register({
    name: "get_dual_cam_health",
    description: "Read the dual-camera hardware rig status (dual_cam_paired, blind_spot_flag: true, India-only scope) and current view/threshold settings. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => {
      const d = readDual();
      return {
        ok: true,
        rig: DUAL_RIG,
        cameraView: d.cameraView || "paired",
        activeLayers: d.activeLayers || [],
        threshold: typeof d.threshold === "number" ? d.threshold : 0.5,
        onDeviceEdgeFirst: true,
        rawVideoUploaded: false,
        facialRecognition: false,
      };
    },
  });

  actions.register({
    name: "get_agent_scores",
    description: "Read the latest per-agent scores, uncertainty, quality_gate (ok/degraded/unsupported), sensor_distance_ok, calibration_ok, and Suraksha Samanvayak triage decision. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => {
      const d = readDual();
      return {
        ok: true,
        region: "IN",
        blind_spot_flag: true,
        agentOutputs: d.agentOutputs || [],
        triage: d.triage || null,
        sop: d.sop || null,
      };
    },
  });

  actions.register({
    name: "get_trigger_matrix",
    description: "Read the deterministic India-only trigger-to-SOP matrix used by SPOC Salahkar (spoc_advisor). Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => ({
      ok: true,
      region: "IN",
      autoDispatch: false,
      humanSpocApprovalRequired: true,
      matrix: TRIGGER_MATRIX,
    }),
  });

  actions.register({
    name: "get_sensor_limitations",
    description: "Read explicit dual-camera blind spots, SNR/homography calibration limits, and non-evidentiary boundaries (no 360-degree claim, no facial recognition, no automated intoxication/lip-reading proof). Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => ({
      ok: true,
      rig: DUAL_RIG,
      exclusions: [
        "No 360-degree claim: only two directional cameras (cam_user_facing and cam_front_facing).",
        "No facial recognition, watchlist lookups, or persistent PII tracking.",
        "No automated accusations: lip-reading, intoxication, drug use, or medical impairment are never classified as legal proof.",
        "No 112 replacement or auto-dispatch: human SPOC approval is mandatory.",
        "Swasthya Sanket (vitals_proxy_agent) is hard-gated at SNR >= 12 dB and distance <= 1.8m.",
        "Sadak Sathi (vehicle_compliance_agent) is degraded without ground-plane homography calibration.",
      ],
    }),
  });

  actions.register({
    name: "switch_camera_view",
    description: "Switch the active camera view on /dual-cam between paired, cam_user_facing, or cam_front_facing.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cameraView"],
      properties: {
        cameraView: { type: "string", enum: ["paired", "cam_user_facing", "cam_front_facing"] },
      },
    },
    execute: (args) => {
      const d = readDual();
      d.cameraView = args.cameraView;
      writeDual(d);
      return { ok: true, cameraView: d.cameraView, blind_spot_flag: true };
    },
  });

  actions.register({
    name: "filter_agent_layers",
    description: "Select which of the 6 independent data-science agent layers are displayed on /dual-cam.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["agents"],
      properties: {
        agents: {
          type: "array",
          minItems: 1,
          items: {
            type: "string",
            enum: [
              "body_gesture_agent",
              "hand_object_agent",
              "vehicle_compliance_agent",
              "perimeter_threat_agent",
              "vitals_proxy_agent",
              "speech_lip_anomaly_agent",
            ],
          },
        },
      },
    },
    execute: (args) => {
      const d = readDual();
      d.activeLayers = args.agents;
      writeDual(d);
      return { ok: true, activeLayers: d.activeLayers };
    },
  });

  actions.register({
    name: "set_confidence_threshold",
    description: "Set the multi-agent triage confidence threshold on /dual-cam (between 0.25 and 0.85).",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["threshold"],
      properties: {
        threshold: { type: "number", minimum: 0.25, maximum: 0.85 },
      },
    },
    execute: (args) => {
      const d = readDual();
      d.threshold = Number(args.threshold);
      writeDual(d);
      return { ok: true, threshold: d.threshold };
    },
  });

  // ---- The live network. The open page owns this state, and these actions only look at it or ask. ----
  // No action here can approve, submit or publish. Only a person can, on the page itself.
  const network = () => globalThis.MIS_NETWORK;
  const closed = { ok: false, reason: "Open a page of this site first. This action works on the open page." };

  actions.register({
    name: "get_live_status",
    description: "Read the continuous reporting state: running or paused, last pulse time, severity, alerts with their life cycle, and the latest log records. Says whether the feed is made up. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => (network() ? { ok: true, ...network().status() } : closed),
  });

  actions.register({
    name: "list_agents",
    description: "Read the full contract of each of the ten agents: purpose, capabilities, input and output schema, delegation, failure handling, provenance, uncertainty and audit. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => (network() ? { ok: true, agents: network().agents() } : closed),
  });

  actions.register({
    name: "run_safety_workflow",
    description: "Work through one of the six safety workflows on its made-up sample, and read each step with its basis and the action it would ask for. Nothing is asked for or sent.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["workflowId"],
      properties: { workflowId: { type: "string", enum: ["sakhi", "sadak", "agni", "parivar", "jan", "nagrik"] } },
    },
    execute: (args) => (network() ? network().workflow(args.workflowId) : closed),
  });

  actions.register({
    name: "propose_safety_action",
    description: "Ask for a safety action. Irreversible ones stop and wait for a person, and this can never approve them. Use a new key for each request; the same key never runs twice.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["capability", "agent", "key", "args"],
      properties: {
        capability: { type: "string", enum: ["get_helplines", "check_location", "seal_evidence", "prepare_call_brief", "record_hazard", "record_checkin", "share_case_with_responder", "publish_advisory", "refer_to_authority"] },
        agent: { type: "string", minLength: 4, maxLength: 60 },
        key: { type: "string", minLength: 6, maxLength: 80 },
        args: {
          type: "object",
          additionalProperties: false,
          description: "Only the fields this capability takes, as list_agents and agents.json give them. A missing or extra field is refused with its name.",
          properties: {
            text: { type: "string" }, number: { type: "string" }, place: { type: "string" }, situation: { type: "string" }, category: { type: "string" }, description: { type: "string" },
            lat: { type: "number" }, lon: { type: "number" }, label: { type: "string" }, status: { type: "string" }, summary: { type: "string" }, shareLocation: { type: "boolean" },
            title: { type: "string" }, message: { type: "string" }, level: { type: "string" }, area: { type: "string" }, authority: { type: "string" },
          },
        },
      },
    },
    execute: (args) => (network() ? network().propose(args) : closed),
  });
}
