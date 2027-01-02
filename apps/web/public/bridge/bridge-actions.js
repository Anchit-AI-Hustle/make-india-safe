// Cross-site public read actions shared by Make India Safe through its Open Agentic Web bridge.
// Allows any partner agentic website (hospitals, transport, weather, civic portals) to query
// public Indian emergency helplines, safety safeguards, and right-use playbooks without accessing private data.

const PUBLIC_HELPLINES = [
  { number: "112", service: "National Emergency (Police, Fire, Ambulance - ERSS)" },
  { number: "100", service: "Police" },
  { number: "101", service: "Fire" },
  { number: "108", service: "Ambulance & Trauma Care" },
  { number: "181", service: "Women's Helpline" },
  { number: "1098", service: "Childline" },
  { number: "1033", service: "National Highway Patrol (NHAI)" },
  { number: "1930", service: "National Cyber Crime Helpline" },
];

const PUBLIC_PLAYBOOKS = {
  medical: "Verify unresponsiveness -> Call 108/112 -> Alert nearest first-aider -> Keep access lane clear -> Zero public video sharing.",
  road_crash: "Verify on God's Eye / landmark -> Call 1033/108 -> Publish geo-rounded driver warning -> Log human-verified MV Act record.",
  womens_safety: "Offer discreet SOS -> Alert opted-in trusted contacts -> Call 112/181 -> Zero facial profiling & encrypted contact.",
  fire_hazard: "Verify smoke/flame -> Evacuate via stairs staying low -> Call 101/112 -> Manual human secondary check for cargo cues.",
  crowd_safety: "Verify density choke point -> Open secondary exits -> Publish calm verified rerouting notice -> Pre-stage 108/NDRF.",
  child_elderly: "Voluntary family welfare check-in -> Immediate 112/1098 guidance if missing -> Keep family contact details private.",
  unattended_bag: "Verify owner departure -> Calm 50m cordon without touching -> Notify 112 security specialists.",
  traffic_discipline: "Clear blocked emergency lane first -> Human-verified MV Act e-Challan -> Log greyspot for engineering fix.",
  infrastructure_civic: "Acknowledge report with tracking code -> Assign Municipal/PWD crew -> Publish detour warning.",
  cyber_fraud: "Call 1930 immediately for golden-hour freeze -> File at cybercrime.gov.in -> Never share OTPs or PINs.",
};

export function registerActions(actions) {
  actions.register({
    name: "get_safety_network_state",
    description: "Read Make India Safe's public Indian emergency helplines, core mission, constitutional safeguards, and public safety links. Changes nothing and returns only public information.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => ({
      platform: "Make India Safe - Open Agentic Safety Network",
      url: "https://make-india-safe.anchit-tandon.com/",
      coreMission: "Detect -> Understand -> Verify -> Assist -> Coordinate -> Prevent",
      helplines: PUBLIC_HELPLINES,
      safeguards: {
        facialRecognition: false,
        automatedFinesOrDispatch: false,
        humanVerificationRequired: true,
      },
    }),
  });

  actions.register({
    name: "get_use_case_playbook",
    description: "Read the verified right-use help summary for a given Indian safety domain.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["domain"],
      properties: {
        domain: { type: "string", enum: Object.keys(PUBLIC_PLAYBOOKS) },
      },
    },
    execute: (args) => {
      const summary = PUBLIC_PLAYBOOKS[args.domain];
      if (!summary) return { ok: false, reason: "Unknown safety domain." };
      return { ok: true, domain: args.domain, rightUseSummary: summary };
    },
  });

  actions.register({
    name: "list_agents",
    description: "Read the public contracts of the ten Make India Safe agents, or of one of them. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: { type: "object", additionalProperties: false, properties: { id: { type: "string", maxLength: 60 } } },
    execute: async (args) => {
      const { agents } = await (await fetch(new URL("../agents.json", import.meta.url))).json();
      const found = args.id ? agents.filter((a) => a.id === args.id) : agents;
      return found.length ? { ok: true, agents: found } : { ok: false, reason: "There is no such agent." };
    },
  });
}
