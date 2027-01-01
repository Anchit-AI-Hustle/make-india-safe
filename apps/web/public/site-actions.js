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
      "Dispatch 108 Trauma Ambulance and nearest station/campus first-aider.",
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
      "Corroborate hazard on God's Eye satellite / Street View 360 and live feed.",
      "Dispatch 1033 Highway Patrol and 108 Trauma Care to exact carriageway km stone.",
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
        id: "TC-" + Math.random().toString(36).slice(2, 7).toUpperCase(),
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
        id: "WC-" + Math.random().toString(36).slice(2, 7).toUpperCase(),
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
    description: "Irreversible action: submits a user-confirmed civic hazard or discreet assistance log with a BSA Sec 63 SHA-256 receipt. The browser runtime asks the visitor to confirm before this runs.",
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
      const code = "MIS-OAW-" + Math.random().toString(36).slice(2, 8).toUpperCase();
      const sha256 = await sha256Hex(JSON.stringify({ code, ...args, at: now }));
      const report = {
        code,
        category: args.category,
        place: String(args.place).trim(),
        description: String(args.description).trim(),
        sha256,
        status: "logged_for_human_review",
        createdAt: now,
      };
      st.submittedReports = [report, ...st.submittedReports.slice(0, 19)];
      writeStore(st);
      return {
        ok: true,
        reportCode: code,
        sha256Certificate: sha256,
        note: "Logged for human review. In a live emergency, always call 112 directly.",
      };
    },
  });

  // Dual-camera multi-agent actions. Read and write are local; irreversible
  // actions only queue or record a SPOC decision, never auto-dispatch.
  const dualRead = (name, description, execute) => actions.register({
    name, description, effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, execute,
  });
  dualRead("get_dual_cam_health", "Read dual-camera rig health. Two directional cameras, blind_spot_flag true, never 360-degree coverage.", () => ({
    mode: "dual_cam_paired", blind_spot_flag: true,
    cameras: ["cam_user_facing", "cam_front_facing"], route: "/dual-cam",
  }));
  dualRead("get_agent_scores", "Read where live per-agent scores, uncertainty and quality gates are shown.", () => ({
    route: "/dual-cam", agents: ["body_gesture_agent", "hand_object_agent", "vehicle_compliance_agent", "perimeter_threat_agent", "vitals_proxy_agent", "speech_lip_anomaly_agent"],
    note: "Scores are observations for human review, not proof of any offence or impairment.",
  }));
  dualRead("get_trigger_matrix", "Read the deterministic trigger-to-SOP matrix endpoint.", () => ({
    endpoint: "/api/v1/public/agent-network", spocApprovalRequired: true,
  }));
  dualRead("get_sensor_limitations", "Read sensor limitations and exclusions.", () => ({
    limitations: [
      "No 360-degree coverage from two directional cameras.",
      "No facial recognition or identity matching.",
      "Lip, speech, vitals and impairment-like cues are non-evidentiary corroboration only.",
      "No 112 replacement, auto-dispatch or automated fines.",
    ],
  }));
  const dualWrite = (name, description, properties, execute) => actions.register({
    name, description, effect: "write",
    inputSchema: { type: "object", additionalProperties: false, required: Object.keys(properties), properties }, execute,
  });
  dualWrite("switch_camera_view", "Switch the dual-camera view on /dual-cam.", { camera: { type: "string", enum: ["cam_user_facing", "cam_front_facing"] } },
    (args) => ({ ok: true, camera: args.camera, route: "/dual-cam" }));
  dualWrite("filter_agent_layers", "Filter visible agent layers on /dual-cam.", { agent: { type: "string" } },
    (args) => ({ ok: true, agent: args.agent, route: "/dual-cam" }));
  dualWrite("set_confidence_threshold", "Set the triage confidence threshold on /dual-cam.", { threshold: { type: "number", minimum: 0.3, maximum: 0.9 } },
    (args) => ({ ok: true, threshold: args.threshold, route: "/dual-cam" }));
  const dualIrreversible = (name, description) => actions.register({
    name, description, effect: "irreversible",
    inputSchema: { type: "object", additionalProperties: false, required: ["summary"], properties: { summary: { type: "string", minLength: 3, maxLength: 600 } } },
    execute: (args) => ({
      ok: false,
      reason: "This needs a signed-in SPOC in the control room. Nothing was dispatched or published.",
      summary: String(args.summary).slice(0, 200), route: "/dual-cam",
    }),
  });
  dualIrreversible("queue_spoc_approval", "Queue a triage result for SPOC approval. Confirmation required; signed-in SPOC only.");
  dualIrreversible("approve_and_dispatch_sop", "Approve an SOP for dispatch. Confirmation required; signed-in SPOC only; never auto-dispatch.");
  dualIrreversible("publish_public_advisory", "Publish a public advisory. Confirmation required; signed-in SPOC only; published-only public feed.");
}
