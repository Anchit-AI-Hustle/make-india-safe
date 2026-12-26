// The public side. It works without an account; signing in adds your own reports and notices.
import { $, Offline, api, badge, empty, field, form, html, isStaff, page, plain, position, session, setSession, severityBadge, toast, values, when } from "./lib.js";
import { drawMap, mapBox } from "./map.js";

const HELPLINES = [["112", "All emergencies"], ["100", "Police"], ["101", "Fire"], ["108", "Ambulance"], ["1098", "Child helpline"], ["181", "Women helpline"], ["1930", "Cyber crime"]];
const GUIDES = [
  ["Fire or smoke", ["Stay low, under the smoke.", "Use the stairs, never the lift.", "Once you are outside, call 101 or 112."]],
  ["Road crash", ["Move to a safe place away from traffic if you can.", "Call 112 or 108.", "Do not move someone who is badly hurt unless there is fire or another immediate danger."]],
  ["Flooded road", ["Do not walk or drive through moving water.", "Go to higher ground and follow official advice."]],
  ["Earthquake", ["Drop to your hands and knees, away from glass.", "Cover your head and neck under a strong table and hold on.", "When the shaking stops, go to an open place."]],
];
export const PUBLIC_NAV = [["home", "Alerts"], ["map", "Map"], ["report", "Report"], ["guides", "Guides"], ["account", "Account"]];

const helplines = html`<section class="card"><h2>Emergency numbers</h2><div class="tiles">${HELPLINES.map(([n, l]) => html`<a class="tile" href="tel:${n}"><strong>${n}</strong><span>${l}</span></a>`)}</div></section>`;

async function home() {
  let list;
  try {
    const { advisories } = await api("/api/citizen/feed");
    list = advisories.length ? advisories.map((a) => html`<article class="item"><div class="row"><h3>${a.title}</h3>${severityBadge(a.severity)}</div><p>${a.body}</p><p class="muted">${a.city} &middot; ${when(a.created_at)}</p></article>`)
      : empty("There are no official alerts right now.");
  } catch (e) { list = empty(e instanceof Offline ? "Alerts cannot be loaded right now. The emergency numbers below still work." : e.message); }
  return page("Alerts near you", "Only official alerts that staff have published.", html`<section class="sos"><div><h2>In danger now?</h2><p>Call 112. It reaches police, fire and ambulance.</p></div><a class="btn call" href="tel:112">Call 112</a></section><section class="card">${list}</section>${helplines}`);
}

async function map() {
  const d = await api("/api/citizen/map");
  const points = [
    ...d.verified_public_incidents.filter((i) => i.lat != null).map((i) => ({ kind: "incident", lat: i.lat, lon: i.lon, title: i.category, text: i.note || i.city })),
    ...d.public_services.map((s) => ({ kind: "place", lat: s.lat, lon: s.lon, title: s.name, text: `${plain(s.place_type)}, ${s.status}` })),
  ];
  return [page("Map", points.length ? "Verified incidents, hospitals and shelters that staff have published." : "Nothing has been published on the map yet.", mapBox(true)), () => drawMap(points)];
}

async function report() {
  return page("Report something", "Reports go to the control room. This is not an emergency call.", html`
    <section class="sos"><div><h2>Is anyone in danger?</h2><p>Call 112 first. A report here can take time to be read.</p></div><a class="btn call" href="tel:112">Call 112</a></section>
    <div class="columns"><section class="card"><h2>Send a report</h2>${form("report", html`
      ${field("What is it?", "report_type", { options: [["road_hazard", "Road hazard or crash"], ["waterlogging", "Water on the road or flooding"], ["public_safety_tip", "Another safety problem"], ["sos", "Someone needs help now"]] })}
      ${field("What did you see?", "description", { type: "textarea", minlength: 3, maxlength: 1000 })}
      ${field("City", "city", { required: false, maxlength: 80 })}
      <div class="place-line"><button type="button" class="btn" data-do="add-position">Add my position</button><span id="position" class="muted">No position added</span></div>`, "Send report")}<div id="report-done"></div></section>
    <section class="card"><h2>Check a report</h2><p class="muted">Use the code you got when you sent it.</p>${form("track", field("Tracking code", "code", { minlength: 8, maxlength: 24, autocomplete: "off" }), "Check")}<div id="track-result" role="status"></div></section></div>`);
}
const REPORT_STATUS = { received: "Received, not read yet", seen: "Read by staff", incident_raised: "Being handled as an incident", closed: "Closed" };

const guides = async () => page("What to do", "These pages also work without a connection.", html`<div class="columns">${GUIDES.map(([t, steps]) => html`<section class="card"><h2>${t}</h2><ol>${steps.map((s) => html`<li>${s}</li>`)}</ol></section>`)}</div>${helplines}`);

async function account() {
  if (!session.user) return signIn();
  const u = session.user, staff = isStaff();
  if (staff) return page(u.full_name, `${plain(u.role)} · ${u.email}`, html`${u.must_change_password ? html`<p class="notice">Choose your own password to continue.</p>` : ""}<div class="columns">
    <section class="card"><h2>Change password</h2>${form("password", html`${field("Current password", "current", { type: "password", autocomplete: "current-password" })}${field("New password", "new", { type: "password", minlength: 12, autocomplete: "new-password", hint: "At least 12 characters" })}`, "Change password")}</section>
    <section class="card"><h2>Two-step sign-in</h2>${u.two_step ? html`<p>On. You need your authenticator app to sign in.</p>` : html`<p class="muted">Adds a code from an authenticator app to your password.</p><div id="two-step">${form("two-step-start", field("Password", "password", { type: "password", autocomplete: "current-password" }), "Set up")}</div>`}</section>
    </div><button class="btn" data-do="sign-out">Sign out</button> <button class="btn" data-do="sign-out-all">Sign out on every device</button>`);
  const [reports, notices] = await Promise.all([api("/api/citizen/reports/my"), api("/api/citizen/notices")]);
  return page(`Hello, ${u.full_name}`, "", html`<div class="columns">
    <section class="card"><h2>My reports</h2>${reports.reports.length ? reports.reports.map((r) => html`<article class="item"><div class="row"><h3>${plain(r.report_type)}</h3>${badge(REPORT_STATUS[r.status], "info")}</div><p>${r.description}</p><p class="muted">${when(r.created_at)}</p></article>`) : empty("You have not sent a report while signed in.")}</section>
    <section class="card"><h2>My notices</h2>${[...notices.fines, ...notices.cases].map(notice)}
      <p class="muted">If an office gave you a claim code for a fine or case, enter it to see the notice here.</p>${form("claim", field("Claim code", "code", { minlength: 12, maxlength: 24, autocomplete: "off" }), "Add notice")}</section></div>
    <button class="btn" data-do="sign-out">Sign out</button> <button class="btn danger-text" data-do="delete-account">Delete my account</button>`);
}
const notice = (n) => html`<article class="item"><div class="row"><h3>${n.title}</h3>${badge(plain(n.status))}</div><p>${n.office} &middot; Official number ${n.official_ref} &middot; ${n.legal_sections}</p>
  ${n.kind === "fine" ? html`<p><strong>&#8377;${n.amount_inr.toLocaleString("en-IN")}</strong>. Pay or check it only on the official portal, <a href="https://echallan.parivahan.gov.in" target="_blank" rel="noopener">echallan.parivahan.gov.in</a>.</p>
    ${n.status === "recorded" ? html`<button class="btn" data-do="contest" data-id="${n.id}">I disagree with this</button>` : n.citizen_note ? html`<p class="muted">You wrote: ${n.citizen_note}</p>` : ""}`
    : n.acknowledged_at ? html`<p class="muted">You confirmed reading this on ${when(n.acknowledged_at)}.</p>` : html`<button class="btn" data-do="acknowledge" data-id="${n.id}">I have read this</button>`}</article>`;

async function signIn() {
  let setup = false;
  try { setup = (await api("/api/auth/setup")).needed; } catch { /* the forms below will say so */ }
  const phone = field("Mobile number", "phone", { type: "tel", inputmode: "numeric", minlength: 10, maxlength: 16, autocomplete: "tel" }), pin = (auto) => field("6-digit PIN", "pin", { type: "password", inputmode: "numeric", pattern: "[0-9]{6}", maxlength: 6, autocomplete: auto });
  return page("Account", "You can read alerts and send reports without an account.", html`${setup ? html`<section class="card"><h2>Set up this installation</h2><p class="muted">Creates the first commander. The code is the MIS_SETUP_CODE value on the server.</p>${form("setup", html`${field("Setup code", "code", { type: "password", autocomplete: "off" })}${field("Your name", "full_name", { minlength: 2 })}${field("Email", "email", { type: "email" })}${field("Password", "password", { type: "password", minlength: 12, autocomplete: "new-password", hint: "At least 12 characters" })}`, "Create commander")}</section>` : ""}
    <div class="columns"><section class="card"><h2>Sign in</h2>${form("phone-login", html`${phone}${pin("current-password")}`, "Sign in")}</section>
    <section class="card"><h2>Create an account</h2>${form("phone-signup", html`${field("Your name", "full_name", { minlength: 2, maxlength: 120, autocomplete: "name" })}${phone}${pin("new-password")}${field("I agree that my name, number and reports are stored so that staff can act on them. I can delete my account at any time.", "consent", { type: "checkbox" })}`, "Create account")}</section>
    <section class="card"><h2>Staff sign-in</h2>${form("staff-login", html`${field("Email", "email", { type: "email", autocomplete: "username" })}${field("Password", "password", { type: "password", autocomplete: "current-password" })}<div id="otp"></div>`, "Sign in")}</section></div>`);
}

export const publicPages = { home, map, report, guides, account };

let here = null, reportKey = null;
const enter = async (r) => { setSession(r.access_token, r.user); location.hash = isStaff() ? (r.user.must_change_password ? "#/account" : "#/overview") : "#/account"; return true; };
const refreshMe = async () => setSession(session.token, await api("/api/auth/me"));

export const publicForms = {
  async report(f) {
    reportKey ||= crypto.randomUUID();
    const r = await api("/api/citizen/reports", { method: "POST", key: reportKey, body: { ...values(f), ...here } });
    f.reset(); here = reportKey = null; $("#position").textContent = "No position added";
    $("#report-done").innerHTML = html`<div class="notice"><p><strong>Received.</strong> Your tracking code is <code>${r.tracking_code}</code>. Write it down: it is shown only once.</p><p>${r.message}</p></div>`;
  },
  async track(f) { const r = await api(`/api/citizen/reports/status?code=${encodeURIComponent(values(f).code)}`); $("#track-result").innerHTML = html`<p class="notice">${REPORT_STATUS[r.status]}. Sent ${when(r.created_at)}.</p>`; },
  "phone-login": async (f) => enter(await api("/api/auth/phone-login", { method: "POST", body: values(f) })),
  "phone-signup": async (f) => enter(await api("/api/auth/phone-signup", { method: "POST", body: values(f) })),
  setup: async (f) => enter(await api("/api/auth/setup", { method: "POST", body: values(f) })),
  async "staff-login"(f) {
    try { return await enter(await api("/api/auth/login", { method: "POST", body: values(f) })); } catch (e) {
      if (e.twoStep && !$("#otp input")) $("#otp").innerHTML = field("Code from your authenticator app", "otp", { inputmode: "numeric", pattern: "[0-9]{6}", maxlength: 6, autocomplete: "one-time-code" });
      throw e;
    }
  },
  async password(f) { await api("/api/auth/password", { method: "POST", body: values(f) }); await refreshMe(); toast("Password changed"); return true; },
  async "two-step-start"(f) {
    const r = await api("/api/auth/two-step/start", { method: "POST", body: values(f) });
    $("#two-step").innerHTML = html`<p>Add this key to your authenticator app, then enter the code it shows.</p><p><code class="key">${r.secret}</code></p><p><a href="${r.uri}">Open in an app on this device</a></p>${form("two-step-confirm", field("6-digit code", "code", { inputmode: "numeric", pattern: "[0-9]{6}", maxlength: 6, autocomplete: "one-time-code" }), "Turn on")}`;
  },
  async "two-step-confirm"(f) { await api("/api/auth/two-step/confirm", { method: "POST", body: values(f) }); await refreshMe(); toast("Two-step sign-in is on"); return true; },
  async claim(f) { await api("/api/citizen/notices/claim", { method: "POST", body: values(f) }); return true; },
  async contest(f) { await api(`/api/citizen/fines/${f.dataset.id}/respond`, { method: "POST", body: { action: "contest", ...values(f) } }); toast("Sent to the office"); return true; },
};
export const publicActions = {
  async "add-position"() { $("#position").textContent = "Finding your position"; try { here = await position(); $("#position").textContent = `Position added (${here.lat.toFixed(3)}, ${here.lon.toFixed(3)})`; } catch (e) { $("#position").textContent = e.message; } },
  async "sign-out"() { try { await api("/api/auth/logout", { method: "POST" }); } finally { setSession(null, null); location.hash = "#/home"; } },
  async "sign-out-all"() { await api("/api/auth/logout?everywhere=true", { method: "POST" }); setSession(null, null); location.hash = "#/home"; },
  async acknowledge(b) { await api(`/api/citizen/cases/${b.dataset.id}/acknowledge`, { method: "POST" }); return true; },
};
