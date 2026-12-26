// The control room. The server checks every permission again; hiding a button here is only a courtesy.
import { $, SEVERITY, api, badge, empty, field, form, html, openDialog, page, plain, session, severityBadge, span, toast, values, when } from "./lib.js";
import { drawMap, mapBox } from "./map.js";

const MANAGERS = ["national_commander", "state_admin"], FIELD = ["traffic_ops", "police_ops", "fire_ems", "border_customs", "civil_defense"], ALL = [...MANAGERS, ...FIELD, "auditor"];
const OPERATORS = [...MANAGERS, ...FIELD], PUBLISHERS = [...MANAGERS, "civil_defense"], ROAD = [...MANAGERS, "traffic_ops"], FINES = [...ROAD, "police_ops"], CASES = [...MANAGERS, "police_ops"], AUDIT = ["national_commander", "auditor"];
const can = (roles) => roles.includes(session.user?.role);
export const STAFF_NAV = () => [
  ["overview", "Overview", ALL], ["incidents", "Incidents", ALL], ["inbox", "Public reports", OPERATORS], ["staff-map", "Map", ALL], ["analyse", "Analyse footage", OPERATORS], ["devices", "Cameras and sensors", ALL],
  ["responders", "Responders", ALL], ["publishing", "What the public sees", ALL], ["roads", "Road safety", ALL], ["places", "Hospitals and shelters", ALL], ["notices", "Fines and cases", [...FINES, "auditor"]],
  ["evidence", "Evidence", ALL], ["figures", "Figures", ALL], ["categories", "Categories", ALL], ["team", "Staff", MANAGERS], ["audit", "Audit record", AUDIT], ["account", "My account", ALL],
].filter(([, , roles]) => can(roles));

const CHECK = { pending_human_verification: ["Needs checking", "warn"], verified: ["Verified", "ok"], dismissed_false_positive: ["Dismissed", ""] };
const table = (heads, rows, none) => rows.length ? html`<div class="scroll" tabindex="0"><table><thead><tr>${heads.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr>${r.map((c, i) => html`<td data-label="${heads[i]}">${c}</td>`)}</tr>`)}</tbody></table></div>` : empty(none);
const test = (x) => x.is_test ? badge("Test", "info") : "";
const incidentRow = (i) => html`<a class="item link ${i.severity}" href="#/incident/${i.id}"><div class="row"><h3>${i.title}</h3><span>${i.overdue ? badge("Waiting too long", "danger") : ""} ${severityBadge(i.severity)} ${badge(...CHECK[i.verification_status])} ${test(i)}</span></div><p>${i.observed_cue}</p><p class="muted">${i.city || "City not given"} &middot; ${when(i.created_at)} &middot; ${plain(i.status)}</p></a>`;
const city = () => field("City", "city", { minlength: 2, maxlength: 80, value: session.user.areas.length === 1 && session.user.areas[0] !== "IN-ALL" ? session.user.areas[0] : "" });
const latlon = (required) => html`<div class="pair">${field("Latitude", "lat", { type: "number", step: "any", min: -90, max: 90, required })}${field("Longitude", "lon", { type: "number", step: "any", min: -180, max: 180, required })}</div>`;
const add = (text, name) => html`<button class="btn primary" data-do="${name}">${text}</button>`;

async function overview() {
  const d = await api("/api/admin/overview"), k = d.kpis;
  const tiles = [["Need checking", k.pending_human_verification, "incidents"], ["Open incidents", k.active_incidents, "incidents"], ["Calls for help", k.open_citizen_sos, "inbox"], ["Unread reports", k.open_reports, "inbox"], ["Responders out", k.dispatched_units, "responders"], ["Cameras and sensors", k.devices_registered, "devices"]];
  return page("Overview", "Updates every 30 seconds.", html`<div class="tiles counts">${tiles.map(([l, n, to]) => html`<a class="tile" href="#/${to}"><strong>${n}</strong><span>${l}</span></a>`)}</div>
    <section class="card"><h2>Next to handle</h2>${d.priority_triage_queue.length ? d.priority_triage_queue.map(incidentRow) : empty("Nothing is waiting. New incidents come from cameras, sensors, uploads, public reports and staff.")}</section>`, can(OPERATORS) ? add("Add incident", "add-incident") : "");
}
async function incidents() {
  const { incidents: all } = await api("/api/admin/incidents");
  return page("Incidents", "The latest 200 in your areas.", html`<section class="card">${all.length ? all.map(incidentRow) : empty("There are no incidents yet.")}</section>`, can(OPERATORS) ? add("Add incident", "add-incident") : "");
}

const STEP = { incident_raised: "Raised", incident_verified: "Verified", incident_dismissed: "Dismissed", incident_published: "Shown to the public", incident_unpublished: "Hidden from the public", responder_assigned: "Responder assigned", responder_acknowledged: "Responder confirmed", responder_arrived: "Responder arrived", responder_closed: "Responder finished", incident_resolved: "Resolved", incident_reopened: "Reopened" };
const NEXT = { dispatched: ["acknowledged", "Confirmed"], acknowledged: ["arrived", "Arrived"], arrived: ["closed", "Finished"] };
const nextStep = (d) => can(OPERATORS) && NEXT[d.status] ? html`<button class="btn" data-do="step" data-id="${d.id}" data-to="${NEXT[d.status][0]}">${NEXT[d.status][1]}</button>` : "";
async function incident(id) {
  const [i, { categories }] = await Promise.all([api(`/api/admin/incidents/${id}`), api("/api/admin/taxonomy")]);
  const cat = categories.find((c) => c.code === i.category_code), pending = i.verification_status === "pending_human_verification", active = i.verification_status === "verified" && ["open", "dispatched"].includes(i.status);
  const act = (name, text, cls = "") => html`<button class="btn ${cls}" data-do="${name}" data-id="${id}">${text}</button>`;
  return page(i.title, `${cat.label} · ${i.city || "City not given"} · ${when(i.created_at)}`, html`
    ${i.is_test ? html`<p class="notice">This is a test. It is never shown to the public or counted.</p>` : ""}
    <section class="card"><div class="row"><span>${severityBadge(i.severity)} ${badge(...CHECK[i.verification_status])} ${badge(plain(i.status))} ${i.is_public ? badge("Public", "info") : ""}</span></div>
      <p class="lead">${i.observed_cue}</p>
      <p class="muted">Raised by ${plain(i.source_type).toLowerCase()}${i.score != null ? html`. Model score ${i.score.toFixed(2)}, which is not a probability` : ""}.${i.lat != null ? html` <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${i.lat}&mlon=${i.lon}#map=17/${i.lat}/${i.lon}">Show place</a>` : " No exact place."}</p>
      ${i.verification_note ? html`<p>Checked: ${i.verification_note}</p>` : ""}${i.resolution_note ? html`<p>Result: ${i.resolution_note}</p>` : ""}
      ${can(OPERATORS) ? html`<div class="actions">${pending ? html`${act("verify", "It is real", "primary")}${act("dismiss", "False alarm")}` : ""}${active ? html`${act("assign", "Assign responder", "primary")}${act("resolve", "Resolve")}` : ""}
        ${active && !i.is_test && cat.public_layer && can(PUBLISHERS) ? (i.is_public ? act("unpublish", "Hide from the public") : act("publish", "Show to the public")) : ""}
        ${i.verification_status === "verified" && !i.is_test && can(FINES) ? act("record-fine", "Record official fine") : ""}${i.verification_status === "verified" && !i.is_test && can(CASES) ? act("record-case", "Record official case") : ""}
        ${["resolved", "closed"].includes(i.status) && can(MANAGERS) ? act("reopen", "Reopen") : ""}</div>` : ""}</section>
    <div class="columns"><section class="card"><h2>Evidence</h2>${i.evidence.length ? i.evidence.map((e) => html`<div class="item"><p>${plain(e.kind)}, ${Math.round(e.size / 1024)} KB, ${when(e.created_at)}</p>${e.deleted_at ? html`<p class="muted">Deleted on ${when(e.deleted_at)}</p>` : can(OPERATORS) ? html`<button class="btn" data-do="view-evidence" data-id="${e.id}">View</button><div class="shot"></div>` : ""}<p class="hint">SHA-256 ${e.sha256.slice(0, 16)}&hellip; Kept until ${when(e.delete_after)}</p></div>`) : empty("No evidence is attached.")}</section>
    <section class="card"><h2>Responders</h2>${i.dispatches.length ? i.dispatches.map((d) => html`<div class="item row"><div><h3>${d.unit_callsign}</h3><p class="muted">${plain(d.unit_type)}, ${plain(d.status).toLowerCase()}</p></div>${nextStep(d)}</div>`) : empty("Nobody is assigned.")}</section>
    <section class="card"><h2>History</h2><ul class="history">${i.history.map((h) => html`<li>${STEP[h.action] || plain(h.action)} <span class="muted">${plain(h.actor_role).toLowerCase()}, ${when(h.created_at)}</span></li>`)}</ul></section></div>`, html`<a class="btn" href="#/incidents">All incidents</a>`);
}

async function inbox() {
  const { reports } = await api("/api/admin/reports");
  return page("Public reports", "Senders are told that a report is not an emergency call.", html`<section class="card">${reports.length ? reports.map((r) => html`<article class="item ${r.is_sos ? "critical" : ""}"><div class="row"><h3>${r.is_sos ? "Someone needs help" : plain(r.report_type)}</h3>${badge(r.status === "received" ? "New" : "Read", r.status === "received" ? "warn" : "")}</div>
    <p>${r.description}</p><p class="muted">${r.city || "City not given"} &middot; ${when(r.created_at)}${r.lat != null ? html` &middot; <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=17/${r.lat}/${r.lon}">Show place</a>` : ""}</p>
    <div class="actions"><button class="btn primary" data-do="report-raise" data-id="${r.id}" data-type="${r.report_type}">Make incident</button>${r.status === "received" ? html`<button class="btn" data-do="report-seen" data-id="${r.id}">Mark as read</button>` : ""}<button class="btn" data-do="report-close" data-id="${r.id}">Close</button></div></article>`) : empty("No reports are waiting.")}</section>`);
}
async function staffMap() {
  const d = await api("/api/admin/map");
  const points = [
    ...d.incidents.map((i) => ({ kind: "incident", lat: i.lat, lon: i.lon, title: i.title, text: CHECK[i.verification_status][0], link: `#/incident/${i.id}` })), ...d.devices.map((x) => ({ kind: "device", lat: x.lat, lon: x.lon, title: x.name, text: plain(x.kind), link: "#/devices" })),
    ...d.places.map((p) => ({ kind: "place", lat: p.lat, lon: p.lon, title: p.name, text: plain(p.place_type) })), ...d.road_fixes.map((r) => ({ kind: "road_fix", lat: r.lat, lon: r.lon, title: r.corridor_name, text: r.issue }))];
  return [page("Map", points.length ? "Red: incidents. Blue: cameras and sensors. Green: hospitals and shelters. Brown: road fixes." : "Nothing has a position yet.", mapBox(true)), () => drawMap(points)];
}

const LIMITS = html`<details class="card"><summary>What this can and cannot see</summary><ul>
  <li><strong>Measured on held-out pictures.</strong> Fire: 95 of 100 found, 11 of 100 alerts wrong. Smoke: 95 of 100 found, 19 of 100 alerts wrong. Expect worse on your own cameras until you measure there.</li>
  <li><strong>Weak.</strong> Physical struggle: only about 4 of 10 found on CCTV.</li>
  <li><strong>Tested with scripted scenes only.</strong> Wrong way, fall, unattended bag, crowd size.</li>
  <li><strong>Not available.</strong> Crash detection wrongly flagged 15 of 20 ordinary clips, so it is off. Weapons, X-ray contents, identities, number plates and speech are not analysed.</li></ul></details>`;
const analyse = async () => page("Analyse footage", "A person must check everything it finds.", html`<div class="columns"><section class="card">${form("analyse", html`
  ${field("Picture or video", "file", { type: "file", accept: "image/jpeg,image/png,image/webp,video/*", hint: "Pictures up to 8 MB. Video up to 60 MB; the first 60 seconds are analysed." })}
  ${field("What is it?", "material", { options: [["real", "Real footage"], ["synthetic", "Test or generated footage"]] })}
  ${field("Permission reference", "permission", { minlength: 4, maxlength: 160, hint: "The order, consent or agreement that allows this use" })}${city()}
  ${field("Permitted traffic direction", "direction", { required: false, options: [["", "Do not check"], ["1,0", "Left to right"], ["-1,0", "Right to left"], ["0,1", "Towards the camera"], ["0,-1", "Away from the camera"]] })}`, "Analyse")}</section>
  <section class="card" id="analysis" role="status">${empty("Results appear here.")}</section></div>${LIMITS}`);

async function devices() {
  const { devices: list } = await api("/api/admin/devices");
  return page("Cameras and sensors", "Only devices whose owner has authorised this use.", html`<div class="columns">${list.length ? list.map((d) => html`<section class="card"><div class="row"><h2>${d.name}</h2>${badge(!d.active ? "Off" : d.last_seen_at && Date.now() - new Date(d.last_seen_at) < 120000 ? "Connected" : "Not connected", !d.active ? "" : d.last_seen_at && Date.now() - new Date(d.last_seen_at) < 120000 ? "ok" : "warn")}</div>
    <p class="muted">${plain(d.kind)} &middot; ${d.city} &middot; Permission ${d.legal_auth_ref}</p><p class="muted">${d.last_seen_at ? `Last heard from ${when(d.last_seen_at)}` : "Has never connected"}</p>
    ${d.kind === "camera" ? (d.snapshot_at && can(OPERATORS) ? html`<button class="btn" data-do="snapshot" data-id="${d.id}">Latest picture</button><div class="shot"></div>` : html`<p class="muted">No recent picture.</p>`) : ""}
    ${can(MANAGERS) ? html`<div class="actions"><button class="btn" data-do="device-switch" data-id="${d.id}" data-on="${d.active ? "" : "1"}">${d.active ? "Turn off" : "Turn on"}</button><button class="btn" data-do="device-key" data-id="${d.id}">New key</button></div>` : ""}</section>`) : html`<section class="card">${empty("No device is connected. A manager adds one here, then runs the camera program next to it with the key.")}</section>`}</div>`, can(MANAGERS) ? add("Add device", "add-device") : "");
}
async function responders() {
  const { dispatches } = await api("/api/admin/dispatch");
  return page("Responders", "This keeps a record. It does not contact anyone: call the unit by radio or phone.", html`<section class="card">${table(["Unit", "Incident", "City", "Status", "Assigned", ""], dispatches.map((d) => [html`<strong>${d.unit_callsign}</strong><br>${plain(d.unit_type)}`, html`<a href="#/incident/${d.incident_id}">${d.incident_title}</a> ${test(d)}`, d.city, plain(d.status), when(d.created_at), nextStep(d)]), "Nobody has been assigned yet.")}</section>`);
}
async function publishing() {
  const d = await api("/api/admin/public-controls"), chief = can(["national_commander"]);
  return page("What the public sees", "Everything starts hidden. An incident is shown only if someone publishes it and its layer is on.", html`<div class="columns"><section class="card"><h2>Layers</h2>${chief ? "" : html`<p class="muted">Only the national commander can change these.</p>`}
    ${d.controls.map((c) => html`<div class="item row"><div><h3>${c.label}</h3><p class="muted">${c.description}</p></div>${c.locked_private ? badge("Always private") : html`<button class="switch" role="switch" aria-checked="${c.enabled ? "true" : "false"}" aria-label="${c.label}" data-do="layer" data-id="${c.layer_key}" data-on="${c.enabled ? "" : "1"}"${chief ? "" : html` disabled`}></button>`}</div>`)}</section>
    <section class="card"><h2>Advisories</h2>${d.advisories.length ? d.advisories.map((a) => html`<div class="item"><div class="row"><h3>${a.title}</h3>${a.retracted_at ? badge("Withdrawn") : severityBadge(a.severity)}</div><p>${a.body}</p><p class="muted">${a.city} &middot; ${plain(a.advisory_type)} &middot; ${when(a.created_at)}</p>${!a.retracted_at && can(PUBLISHERS) ? html`<button class="btn" data-do="retract" data-id="${a.id}">Withdraw</button>` : ""}</div>`) : empty("No advisory has been published.")}</section></div>`, can(PUBLISHERS) ? add("Publish advisory", "add-advisory") : "");
}
const FIX = [["proposed", "Proposed"], ["approved", "Approved"], ["in_progress", "In progress"], ["completed", "Completed"]];
async function roads() {
  const d = await api("/api/admin/road-safety");
  return page("Road safety", "", html`<div class="columns"><section class="card"><h2>Repeat locations</h2><p class="muted">Places within about 1 km with more than one verified road incident.</p>${table(["Place", "Incidents"], d.hotspots.map((h) => [html`<a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=14/${h.lat}/${h.lon}">${h.city}, ${h.lat}, ${h.lon}</a>`, h.incidents]), "No place has two verified road incidents yet.")}</section>
    <section class="card"><h2>Road fixes</h2>${d.road_fixes.length ? d.road_fixes.map((f) => html`<div class="item"><h3>${f.corridor_name}</h3><p>${f.issue}. Fix: ${f.intervention}</p><p class="muted">${f.city}</p>${can(ROAD) ? html`<label class="sr" for="${f.id}">Status</label><select id="${f.id}" data-change="fix" data-id="${f.id}">${FIX.map(([v, l]) => html`<option value="${v}"${v === f.status ? html` selected` : ""}>${l}</option>`)}</select>` : badge(plain(f.status))}</div>`) : empty("No road fix is recorded.")}</section></div>`, can(ROAD) ? add("Add road fix", "add-fix") : "");
}
async function places() {
  const d = await api("/api/admin/places");
  return page("Hospitals and shelters", "Entered by staff. Hospitals and shelters are public when their layer is on.", html`<section class="card">${table(["Name", "Kind", "City", "Status", "Source", ""], d.places.map((p) => [p.name, plain(p.place_type), p.city, plain(p.status), p.source_note, can(PUBLISHERS) ? html`<button class="btn" data-do="remove-place" data-id="${p.id}">Remove</button>` : ""]), "No place has been entered.")}</section>`, can(PUBLISHERS) ? add("Add place", "add-place") : "");
}
async function notices() {
  const [f, c] = await Promise.all([api("/api/admin/fines"), can([...CASES, "auditor"]) ? api("/api/admin/cases") : { cases: [] }]);
  const rows = (list, money) => table(["Official number", "About", "City", ...(money ? ["Amount"] : []), "Status", "Recipient"], list.map((n) => [n.official_ref, html`<a href="#/incident/${n.incident_id}">${n.title}</a>${n.citizen_note ? html`<br><em>Recipient: ${n.citizen_note}</em>` : ""}`, n.city, ...(money ? [html`&#8377;${n.amount_inr.toLocaleString("en-IN")}`] : []), plain(n.status), n.claimed ? "Has seen it" : "Not claimed"]), "None recorded.");
  return page("Fines and cases", "Copies of notices already issued in the official systems. Nothing is issued here. Record one from a verified incident.", html`<section class="card"><h2>Fines</h2>${rows(f.fines, true)}</section><section class="card"><h2>Cases</h2>${rows(c.cases)}</section>`);
}
async function evidence() {
  const d = await api("/api/admin/evidence");
  return page("Evidence", "Encrypted, fingerprinted, and deleted when its time ends unless the incident or a notice is still open.", html`<section class="card">${table(["Incident", "Kind", "Added", "Kept until", "SHA-256"], d.evidence.map((e) => [html`<a href="#/incident/${e.incident_id}">${e.incident_title}</a> ${test(e)}`, plain(e.kind), when(e.created_at), e.deleted_at ? "Deleted" : when(e.delete_after), html`<code>${e.sha256.slice(0, 16)}&hellip;</code>`]), "No evidence is stored.")}</section>`);
}
async function figures() {
  const [d, link] = await Promise.all([api("/api/admin/analytics/response-times"), api("/api/admin/drishti/health")]);
  const tile = (l, x) => html`<div class="tile"><strong>${span(x.median_seconds)}</strong><span>${l}, middle value of ${x.count}</span></div>`;
  return page("Figures", d.note, html`<div class="tiles counts">${tile("Raised to checked", d.raised_to_decided)}${tile("Assigned to arrived", d.assigned_to_arrived)}${tile("Raised to resolved", d.raised_to_resolved)}</div>
    <section class="card"><h2>By category</h2>${table(["Category", "Raised", "Real", "False alarm"], d.incidents_by_category.map((c) => [c.label, c.total, c.verified, c.dismissed]), "No real incidents yet.")}</section>
    <section class="card"><h2>Drishti connection</h2><p>${link.drishti_connection.connected ? "Connected." : link.drishti_connection.configured ? "Set up, but not answering." : "Not set up."} ${link.verified_webhooks_received} signed events received.</p></section>${LIMITS}`);
}
async function categories() {
  const d = await api("/api/admin/taxonomy");
  return page("Categories", "What counts as each kind of incident. A category describes what can be seen, never an offence.", html`<section class="card">${table(["Category", "What can be seen", "Usual severity", "Public", ""], d.categories.map((c) => [html`<strong>${c.label}</strong>`, c.observable_cues, plain(c.default_severity), c.public_layer ? "Can be published" : "Never", can(["national_commander"]) ? html`<button class="btn" data-do="edit-category" data-id="${c.code}" data-json="${JSON.stringify(c)}">Edit</button>` : ""]), "")}</section>`);
}
const ROLES = () => [...(can(["national_commander"]) ? ["national_commander", "state_admin", "auditor"] : []), ...FIELD].map((r) => [r, plain(r)]);
async function team() {
  const { staff } = await api("/api/admin/staff");
  return page("Staff", "Changes take effect at once.", html`<section class="card">${table(["Name", "Role", "Areas", "Two-step", "Status", ""], staff.map((s) => [html`<strong>${s.full_name}</strong><br>${s.email}`, plain(s.role), s.areas.map((a) => a === "IN-ALL" ? "All India" : a).join(", "), s.two_step ? "On" : "Off", s.active ? (s.must_change_password ? "Has not signed in" : "Active") : "Off",
    s.id === session.user.id ? "You" : html`<div class="actions"><button class="btn" data-do="staff-switch" data-id="${s.id}" data-on="${s.active ? "" : "1"}">${s.active ? "Turn off" : "Turn on"}</button><button class="btn" data-do="staff-reset" data-id="${s.id}">New password</button></div>`]), "")}</section>`, add("Add staff", "add-staff"));
}
async function audit() {
  const [d, v] = await Promise.all([api("/api/admin/audit"), api("/api/admin/audit/verify")]);
  return page("Audit record", "", html`<p class="notice ${v.intact ? "" : "bad"}">${v.intact ? `All ${v.entries} entries fit together. Nothing has been changed or removed inside the record.` : `Entry ${v.first_bad_entry} does not fit. The record may have been changed.`}</p><section class="card">${table(["No.", "When", "Who", "What", "Target"], d.audit_logs.map((a) => [a.seq, when(a.created_at), html`${plain(a.actor_role)}<br><code>${a.actor_id}</code>`, plain(a.action), html`<code>${a.target_id}</code>`]), "Empty.")}</section>`);
}

export const staffPages = { overview, incidents, incident, inbox, "staff-map": staffMap, analyse, devices, responders, publishing, roads, places, notices, evidence, figures, categories, team, audit };

const post = (path, body, more) => api(path, { method: "POST", body, ...more }), put = (path, body) => api(path, { method: "PUT", body });
const secret = (title, text, value) => { openDialog(title, html`<p>${text}</p><p><code class="key">${value}</code></p><p class="muted">It is shown only once.</p><button class="btn primary" data-do="close">Done</button>`); return true; };
const noteForm = (name, id, label, button, more = "") => form(name, html`${more}${field(label, "note", { type: "textarea", minlength: 3, maxlength: 1000 })}`, button, html`data-id="${id}"`);
const categoryOptions = async () => (await api("/api/admin/taxonomy")).categories.map((c) => [c.code, c.label]);
let onceKey;

export const staffForms = {
  async "add-incident"(f) { const r = await post("/api/admin/incidents", values(f), { key: onceKey }); location.hash = `#/incident/${r.id}`; return true; },
  async verify(f) { await post(`/api/admin/incidents/${f.dataset.id}/verify`, { decision: "verify", ...values(f) }); return true; },
  async dismiss(f) { await post(`/api/admin/incidents/${f.dataset.id}/verify`, { decision: "dismiss", ...values(f) }); return true; },
  async resolve(f) { await post(`/api/admin/incidents/${f.dataset.id}/resolve`, values(f)); return true; },
  async reopen(f) { await post(`/api/admin/incidents/${f.dataset.id}/reopen`, values(f)); return true; },
  async publish(f) { await post(`/api/admin/incidents/${f.dataset.id}/publish`, { public: true, ...values(f) }); toast("Published. It shows if its layer is on."); return true; },
  async assign(f) { await post("/api/admin/dispatch", { incident_id: f.dataset.id, ...values(f) }, { key: onceKey }); toast("Recorded. Now contact the unit."); return true; },
  async "record-notice"(f) { const r = await post(`/api/admin/${f.dataset.kind}s`, { incident_id: f.dataset.id, ...values(f) }); return secret("Claim code", "Give this code to the recipient, and to nobody else. It lets them see the notice.", r.claim_code); },
  async "report-raise"(f) { const r = await post(`/api/admin/reports/${f.dataset.id}/triage`, { action: "raise_incident", ...values(f) }); location.hash = `#/incident/${r.incident_id}`; return true; },
  async "report-close"(f) { await post(`/api/admin/reports/${f.dataset.id}/triage`, { action: "close", ...values(f) }); return true; },
  async analyse(f) {
    const file = f.elements.file.files[0], v = values(f), q = new URLSearchParams({ city: v.city, permission: v.permission, material: v.material }), out = $("#analysis");
    if (v.direction) { const [dx, dy] = v.direction.split(","); q.set("dx", dx); q.set("dy", dy); }
    out.innerHTML = html`<p class="empty">Analysing. A one-minute clip can take a minute or more.</p>`;
    try {
      const r = await api(`/api/admin/analyse?${q}`, { method: "POST", raw: file, type: file.type || "video/mp4" });
      out.innerHTML = html`<h2>${r.events.length ? `${r.events.length} to check` : "Nothing raised"}</h2>${r.events.map((e, i) => html`<a class="item link ${e.severity}" href="#/incident/${r.incidents_created[i]}"><h3>${e.label}</h3><p>${e.explanation}</p><p class="muted">From ${e.start_s} s. Score ${e.score.toFixed(2)}</p></a>`)}
        <p>Most people at once: ${r.most_people_at_once}. Most vehicles at once: ${r.most_vehicles_at_once}.</p><p class="muted">${r.pictures_analysed} pictures analysed in ${r.took_seconds} seconds. ${r.events.length ? "" : "This does not prove that nothing happened."}</p>`;
    } catch (e) { out.innerHTML = empty("No result."); throw e; }
  },
  async "add-device"(f) {
    const { direction, ...v } = values(f), r = await post("/api/admin/devices", { ...v, ...(direction ? { traffic_direction: direction.split(",").map(Number) } : {}) });
    return secret("Device key", "Put this key in the camera or sensor program.", r.device_key);
  },
  async "add-advisory"(f) { await post("/api/admin/advisories", values(f)); toast("Published"); return true; },
  async "add-fix"(f) { await post("/api/admin/road-fixes", values(f)); return true; },
  async "add-place"(f) { await post("/api/admin/places", values(f)); return true; },
  async "edit-category"(f) { await put(`/api/admin/taxonomy/${f.dataset.id}`, values(f)); return true; },
  async "add-staff"(f) { const v = values(f), r = await post("/api/admin/staff", { ...v, areas: v.areas.split(",").map((a) => a.trim()).filter(Boolean).map((a) => (/^all india$/i.test(a) ? "IN-ALL" : a)) }); return secret("Temporary password", `Give this to ${r.full_name} in person or by phone. They choose their own at first sign-in.`, r.temporary_password); },
};
export const staffActions = {
  async "add-incident"() { onceKey = crypto.randomUUID(); openDialog("Add incident", form("add-incident", html`${field("Category", "category_code", { options: await categoryOptions() })}${field("Short title", "title", { minlength: 3, maxlength: 160 })}${field("What was seen", "observed_cue", { type: "textarea", minlength: 3, maxlength: 1000 })}${field("Severity", "severity", { options: SEVERITY, value: "medium" })}${city()}${latlon(false)}${field("This is a test", "is_test", { type: "checkbox", required: false })}`, "Add incident")); },
  verify: (b) => openDialog("It is real", noteForm("verify", b.dataset.id, "How did you check?", "Verify")),
  dismiss: (b) => openDialog("False alarm", noteForm("dismiss", b.dataset.id, "Why is it a false alarm?", "Dismiss")),
  resolve: (b) => openDialog("Resolve", noteForm("resolve", b.dataset.id, "What was the result?", "Resolve")),
  reopen: (b) => openDialog("Reopen", noteForm("reopen", b.dataset.id, "Why does it need another look?", "Reopen")),
  publish: (b) => openDialog("Show to the public", form("publish", html`<p>People see the category, city, severity and a rounded position, not your notes or evidence.</p>${field("Advice for the public", "note", { required: false, maxlength: 300 })}`, "Publish", html`data-id="${b.dataset.id}"`)),
  async unpublish(b) { await post(`/api/admin/incidents/${b.dataset.id}/publish`, { public: false }); return true; },
  assign: (b) => { onceKey = crypto.randomUUID(); openDialog("Assign responder", form("assign", html`<p>This records the assignment. Contact the unit yourself.</p>${field("Kind of unit", "unit_type", { options: ["police", "ambulance", "fire", "traffic", "disaster_response", "bomb_disposal"].map((u) => [u, plain(u)]) })}${field("Call sign", "unit_callsign", { minlength: 2, maxlength: 60 })}${field("Notes", "notes", { type: "textarea", required: false, maxlength: 1000 })}`, "Record assignment", html`data-id="${b.dataset.id}"`)); },
  "record-fine": (b) => record(b, "fine"), "record-case": (b) => record(b, "case"),
  async step(b) { await post(`/api/admin/dispatch/${b.dataset.id}/status`, { status: b.dataset.to }); return true; },
  "view-evidence": (b) => picture(b, `/api/admin/evidence/${b.dataset.id}/content`, "Evidence picture"),
  snapshot: (b) => picture(b, `/api/admin/devices/${b.dataset.id}/snapshot`, "Latest camera picture"),
  async "report-seen"(b) { await post(`/api/admin/reports/${b.dataset.id}/triage`, { action: "seen" }); return true; },
  async "report-raise"(b) { openDialog("Make incident", form("report-raise", html`${field("Category", "category_code", { options: await categoryOptions(), value: { road_hazard: "road_hazard", waterlogging: "flood" }[b.dataset.type] || "other_incident" })}${field("Severity", "severity", { options: SEVERITY, value: b.dataset.type === "sos" ? "critical" : "medium" })}`, "Make incident", html`data-id="${b.dataset.id}"`)); },
  "report-close": (b) => openDialog("Close report", noteForm("report-close", b.dataset.id, "Why is nothing more needed?", "Close report")),
  "add-device": () => openDialog("Add device", form("add-device", html`${field("Kind", "kind", { options: [["camera", "Camera"], ["xray", "X-ray scanner"], ["thermal", "Thermal sensor"], ["acoustic", "Sound sensor"], ["trace", "Explosive trace detector"]] })}${field("Name", "name", { minlength: 2, maxlength: 120 })}${field("Permission reference", "legal_auth_ref", { minlength: 4, maxlength: 160, hint: "The owner's authorisation for this use" })}${city()}${latlon(true)}${field("Stream address", "stream_url", { required: false, maxlength: 500, hint: "Cameras only. Stored encrypted and never shown again." })}${field("Permitted traffic direction", "direction", { required: false, options: [["", "Do not check"], ["1,0", "Left to right"], ["-1,0", "Right to left"], ["0,1", "Towards the camera"], ["0,-1", "Away from the camera"]] })}`, "Add device")),
  async "device-switch"(b) { await put(`/api/admin/devices/${b.dataset.id}`, { enabled: !!b.dataset.on }); return true; },
  async "device-key"(b) { return secret("Device key", "The old key has stopped working. Put this one in the device program.", (await post(`/api/admin/devices/${b.dataset.id}/key`)).device_key); },
  async layer(b) { await put(`/api/admin/public-controls/${b.dataset.id}`, { enabled: !!b.dataset.on }); return true; },
  "add-advisory": () => openDialog("Publish advisory", form("add-advisory", html`<p>Everyone can read this as soon as you publish it. Road closures and weather also need their layer to be on.</p>${field("Title", "title", { minlength: 3, maxlength: 160 })}${field("Text", "body", { type: "textarea", minlength: 5, maxlength: 2000 })}${field("Kind", "advisory_type", { options: [["official_advisory", "Official advice"], ["road_closure", "Road closure"], ["weather", "Weather or air quality"], ["civil_defense", "Civil defence"]] })}${field("Level", "severity", { options: [["info", "Information"], ["advisory", "Advice"], ["high", "Serious"], ["critical", "Emergency"]], value: "advisory" })}${city()}`, "Publish")),
  async retract(b) { await post(`/api/admin/advisories/${b.dataset.id}/retract`); return true; },
  "add-fix": () => openDialog("Add road fix", form("add-fix", html`${field("Road", "corridor_name", { minlength: 2, maxlength: 120 })}${field("Problem", "issue", { minlength: 3, maxlength: 300 })}${field("Fix", "intervention", { minlength: 3, maxlength: 300 })}${field("Status", "status", { options: FIX })}${city()}${latlon(false)}`, "Add road fix")),
  "add-place": () => openDialog("Add place", form("add-place", html`${field("Name", "name", { minlength: 2, maxlength: 120 })}${field("Kind", "place_type", { options: [["hospital", "Hospital"], ["shelter", "Shelter"], ["power", "Power site"], ["bridge", "Bridge"], ["other", "Other"]] })}${field("Status", "status", { options: [["operational", "Operational"], ["standby", "Standby"], ["closed", "Closed"]] })}${field("Where this information comes from", "source_note", { minlength: 3, maxlength: 200 })}${city()}${latlon(true)}`, "Add place")),
  async "remove-place"(b) { if (b.dataset.sure) { await api(`/api/admin/places/${b.dataset.id}`, { method: "DELETE" }); return true; } b.dataset.sure = 1; b.textContent = "Remove for good?"; },
  "edit-category": (b) => { const c = JSON.parse(b.dataset.json); openDialog(c.label, form("edit-category", html`${field("Name", "label", { value: c.label, minlength: 3, maxlength: 80 })}${field("What can be seen", "observable_cues", { type: "textarea", value: c.observable_cues, minlength: 3, maxlength: 300 })}${field("Usual severity", "default_severity", { options: SEVERITY, value: c.default_severity })}`, "Save", html`data-id="${c.code}"`)); },
  "add-staff": () => openDialog("Add staff", form("add-staff", html`${field("Name", "full_name", { minlength: 2, maxlength: 120 })}${field("Email", "email", { type: "email" })}${field("Role", "role", { options: ROLES() })}${field("Areas", "areas", { hint: "City names with commas between them, or All India", value: session.user.areas.map((a) => a === "IN-ALL" ? "" : a).filter(Boolean).join(", ") })}`, "Add staff")),
  async "staff-switch"(b) { await put(`/api/admin/staff/${b.dataset.id}`, { active: !!b.dataset.on }); return true; },
  async "staff-reset"(b) { return secret("Temporary password", "Their old password and sign-ins have stopped working. Give this to them in person or by phone.", (await put(`/api/admin/staff/${b.dataset.id}`, { reset_password: true })).temporary_password); },
};
export const staffChanges = { async fix(el) { await put(`/api/admin/road-fixes/${el.dataset.id}`, { status: el.value }); toast("Saved"); } };
function record(b, kind) {
  openDialog(kind === "fine" ? "Record official fine" : "Record official case", form("record-notice", html`<p>Issue it in the official system first, then copy its number here.</p>${field("Official number", "official_ref", { minlength: 4, maxlength: 80 })}${field("About", "title", { minlength: 3, maxlength: 180 })}${field("Law and section", "legal_sections", { minlength: 2, maxlength: 160 })}${field("Issuing office", "office", { minlength: 2, maxlength: 140 })}${kind === "fine" ? field("Amount in rupees", "amount_inr", { type: "number", min: 1, max: 500000 }) : ""}`, "Record", html`data-id="${b.dataset.id}" data-kind="${kind}"`));
}
async function picture(b, path, alt) {
  const { url, headers } = await api(path, { as: "blob" }), taken = headers.get("X-Taken-At");
  b.parentElement.querySelector(".shot").innerHTML = html`<img src="${url}" alt="${alt}" />${taken ? html`<p class="hint">Taken ${when(taken)}</p>` : ""}`;
}
