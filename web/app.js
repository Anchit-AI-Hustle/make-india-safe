// Routing, navigation and one place that handles every click and form.
import { $, Offline, api, closeDialog, empty, field, form, html, isStaff, openDialog, page, session, setSession, toast } from "./lib.js";
import { findPlace, stopMap } from "./map.js";
import { PUBLIC_NAV, publicActions, publicForms, publicPages } from "./public.js";
import { STAFF_NAV, staffActions, staffChanges, staffForms, staffPages } from "./staff.js";

const actions = {
  ...publicActions, ...staffActions, close: closeDialog,
  menu: () => openDialog("Menu", html`<div class="menu">${STAFF_NAV().map(([id, label]) => html`<a class="btn" href="#/${id}">${label}</a>`)}<a class="btn" href="#/home">Public view</a></div>`),
  "delete-account": () => openDialog("Delete my account", html`<p>This deletes your account and your reports at once. Reports that staff already turned into incidents stay, without your name.</p><button class="btn danger" data-do="delete-account-now">Delete for good</button>`),
  async "delete-account-now"() { await api("/api/citizen/account", { method: "DELETE" }); setSession(null, null); closeDialog(); location.hash = "#/home"; toast("Your account is deleted"); },
  contest: (b) => openDialog("I disagree with this", form("contest", html`<p>The office reads your reason. This does not replace a formal objection on the official portal.</p>${field("Your reason", "note", { type: "textarea", minlength: 3, maxlength: 1000 })}`, "Send", html`data-id="${b.dataset.id}"`)),
};
const forms = { ...publicForms, ...staffForms, "map-search": (f) => findPlace(f.elements.q.value) };

function route() {
  const [name, id] = location.hash.replace(/^#\/?/, "").split("/");
  if (staffPages[name] && !isStaff()) return ["account"];
  if (isStaff() && session.user.must_change_password) return ["account"];
  return staffPages[name] || publicPages[name] ? [name, id] : [isStaff() ? "overview" : "home"];
}
let turn = 0;
async function render(quiet = false) {
  const mine = ++turn, [name, id] = route(), main = $("#main");
  const staffView = !!staffPages[name] || (name === "account" && isStaff()), nav = staffView ? STAFF_NAV() : PUBLIC_NAV;
  document.body.className = staffView ? "theme-staff" : "theme-citizen";
  const link = ([to, label]) => html`<a href="#/${to}"${to === name || (name === "incident" && to === "incidents") ? html` aria-current="page"` : ""}>${label}</a>`;
  $("#sidebar").innerHTML = nav.map(link).join("");
  $("#bottom-nav").innerHTML = staffView ? html`${nav.slice(0, 3).map(link)}<button data-do="menu">Menu</button>` : nav.map(link).join("");
  $("#account").innerHTML = isStaff() ? (staffView ? html`<a class="btn" href="#/home">Public view</a>` : html`<a class="btn" href="#/overview">Control room</a>`) : "";
  if (!quiet) { main.innerHTML = html`<p class="empty">Loading</p>`; main.setAttribute("aria-busy", "true"); }
  let made, after;
  try {
    made = await (staffPages[name] || publicPages[name])(id);
    if (Array.isArray(made)) [made, after] = made;
  } catch (e) {
    if (quiet) return;
    made = page(e instanceof Offline ? "Not available right now" : "This did not load", "", html`<section class="card">${empty(e.message)}<button class="btn" data-do="again">Try again</button></section>`);
  }
  if (mine !== turn) return; // the person has moved on
  stopMap();
  main.innerHTML = made; main.removeAttribute("aria-busy");
  document.title = `${$("h1")?.textContent ?? "Make India Safe"} | Make India Safe`;
  after?.();
}
actions.again = () => render();

document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-do]");
  if (e.target.closest("#dialog a")) closeDialog();
  if (!b || b.disabled) return;
  b.disabled = true;
  try { if (await actions[b.dataset.do](b)) await render(true); } catch (err) { toast(err.message, true); } finally { b.disabled = false; }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("form[data-form]");
  if (!f) return;
  e.preventDefault();
  const button = $("button[type=submit], button:not([type])", f), error = $(".form-error", f), inDialog = !!f.closest("dialog");
  if (button.disabled) return;
  button.disabled = true; if (error) error.textContent = "";
  try {
    if (await forms[f.dataset.form](f)) { if (inDialog && f.isConnected) closeDialog(); await render(true); }
  } catch (err) { if (error) error.textContent = err.message; else toast(err.message, true); } finally { button.disabled = false; }
});
document.addEventListener("change", async (e) => {
  const name = e.target.dataset?.change;
  if (name) { try { await staffChanges[name](e.target); } catch (err) { toast(err.message, true); } }
});
$("#dialog").addEventListener("close", (e) => { e.target.innerHTML = ""; }); // one-time codes do not linger in the page
addEventListener("hashchange", () => { closeDialog(); render().then(() => { scrollTo(0, 0); $("#main").focus({ preventScroll: true }); }); });
setInterval(() => { if (!document.hidden && !$("#dialog").open && ["overview", "inbox", "home"].includes(route()[0])) render(true); }, 30000);

localStorage.removeItem("mis_local_demo_state"); localStorage.removeItem("mis_token"); localStorage.removeItem("mis_user"); localStorage.removeItem("mis_local_pins"); // left by the earlier version
render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
