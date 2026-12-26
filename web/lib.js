// Small shared pieces: safe HTML, the API client, dialogs and dates.

const API = document.querySelector('meta[name="mis-api"]').content.replace(/\/$/, "");
export const $ = (selector, root = document) => root.querySelector(selector);

class Html { constructor(text) { this.text = text; } toString() { return this.text; } }
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (v) => (v == null || v === false ? "" : Array.isArray(v) ? v.map(show).join("") : v instanceof Html ? v.text : escape(v));
/** Every value is escaped unless it is itself html`...`. */
export const html = (parts, ...values) => new Html(parts.reduce((out, p, i) => out + p + (i < values.length ? show(values[i]) : ""), ""));

const store = (user) => (user && user.role !== "citizen" ? sessionStorage : localStorage); // staff sign-ins end with the tab
const load = () => { for (const s of [sessionStorage, localStorage]) { try { const v = JSON.parse(s.getItem("mis_session")); if (v?.token) return v; } catch { /* unreadable: signed out */ } } return null; };
export const session = load() || { token: null, user: null };
export const isStaff = () => !!session.user && session.user.role !== "citizen";
export function setSession(token, user) {
  sessionStorage.removeItem("mis_session"); localStorage.removeItem("mis_session");
  Object.assign(session, { token, user });
  if (token) store(user).setItem("mis_session", JSON.stringify({ token, user }));
}

export class Offline extends Error { constructor() { super("The service cannot be reached right now."); } }

export async function api(path, { method = "GET", body, raw, type, key, as = "json" } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  if (body) headers["Content-Type"] = "application/json";
  if (raw) headers["Content-Type"] = type;
  if (key) headers["Idempotency-Key"] = key;
  let r;
  try { r = await fetch(API + path, { method, headers, body: raw || (body && JSON.stringify(body)) }); } catch { connected(false); throw new Offline(); }
  const isJson = (r.headers.get("content-type") || "").includes("json");
  if (!isJson && (as === "json" && r.status !== 204)) { connected(false); throw new Offline(); } // a web host with no API behind it
  connected(true);
  if (!r.ok) {
    const d = isJson ? (await r.json()).detail : null;
    if (r.status === 401 && session.token && !r.headers.get("X-Two-Step") && !path.startsWith("/api/auth/")) { setSession(null, null); location.hash = "#/account"; }
    throw Object.assign(new Error(Array.isArray(d) ? d.map((x) => `${plain(x.loc?.at(-1) ?? "")}: ${x.msg}`).join(". ") : d || "Something went wrong. Try again."), { status: r.status, twoStep: !!r.headers.get("X-Two-Step") });
  }
  return as === "blob" ? { url: URL.createObjectURL(await r.blob()), headers: r.headers } : r.status === 204 ? null : r.json();
}
function connected(yes) { $("#connection").textContent = yes ? "" : "No connection to the service. Emergency numbers still work."; }

export const plain = (code) => String(code ?? "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const when = (iso) => iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
export const span = (s) => s == null ? "No data" : s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;

let toastTimer;
export function toast(text, bad = false) {
  const t = $("#toast"); t.textContent = text; t.className = bad ? "on bad" : "on";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ""; }, bad ? 7000 : 3500);
}
export function openDialog(title, content) {
  const d = $("#dialog");
  d.innerHTML = html`<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="btn icon" data-do="close" aria-label="Close">&times;</button></div>${content}`;
  if (!d.open) d.showModal();
}
export const closeDialog = () => $("#dialog").open && $("#dialog").close();

let fieldId = 0;
export function field(label, name, { type = "text", options, value = "", hint, required = true, ...rest } = {}) {
  const id = `f${++fieldId}`, attrs = Object.entries(rest).filter(([, v]) => v !== false).map(([k, v]) => html` ${k}="${v}"`), need = required ? html` required` : "";
  const box = options ? html`<select id="${id}" name="${name}"${need}${attrs}>${options.map(([v, text]) => html`<option value="${v}"${v === value ? html` selected` : ""}>${text}</option>`)}</select>`
    : type === "textarea" ? html`<textarea id="${id}" name="${name}" rows="3"${need}${attrs}>${value}</textarea>`
      : html`<input id="${id}" name="${name}" type="${type}" value="${value}"${need}${attrs} />`;
  if (type === "checkbox") return html`<label class="check" for="${id}"><input id="${id}" name="${name}" type="checkbox"${need}${attrs} /> <span>${label}</span></label>`;
  return html`<div class="field"><label for="${id}">${label}${required ? "" : html` <span class="muted">(optional)</span>`}</label>${box}${hint ? html`<p class="hint">${hint}</p>` : ""}</div>`;
}
/** A form's values: numbers as numbers, and empty optional fields left out. */
export function values(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === "checkbox") out[el.name] = el.checked;
    else if (el.type !== "file" && el.value.trim() !== "") out[el.name] = el.type === "number" ? Number(el.value) : el.value.trim();
  }
  return out;
}
export const form = (name, fields, button, attrs = "") => html`<form data-form="${name}" ${attrs}>${fields}<p class="form-error" role="alert"></p><button class="btn primary" type="submit">${button}</button></form>`;
export const page = (title, sub, content, side = "") => html`<div class="page-head"><div><h1>${title}</h1>${sub ? html`<p class="muted">${sub}</p>` : ""}</div>${side}</div>${content}`;
export const empty = (text) => html`<p class="empty">${text}</p>`;
export const badge = (text, tone = "") => html`<span class="badge ${tone}">${text}</span>`;
export const SEVERITY = [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["critical", "Critical"]];
export const severityBadge = (s) => badge(plain(s), { critical: "danger", emergency: "danger", high: "warn", advisory: "info" }[s] || "");

export const position = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error("This device cannot give a position."));
  navigator.geolocation.getCurrentPosition((p) => resolve({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6) }), () => reject(new Error("The position was not available. Describe the place in words.")), { enableHighAccuracy: true, timeout: 12000 });
});
