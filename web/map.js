// The map, with a search for places in India.
import { $, html } from "./lib.js";

const PLACES = {
  "gk 2": ["Greater Kailash 2, New Delhi", 28.5343, 77.2435], "gk 1": ["Greater Kailash 1, New Delhi", 28.5504, 77.2345], cp: ["Connaught Place, New Delhi", 28.6315, 77.2167],
  "cr park": ["Chittaranjan Park, New Delhi", 28.5396, 77.2493], saket: ["Saket, New Delhi", 28.5245, 77.2066], "india gate": ["India Gate, New Delhi", 28.6129, 77.2295],
  "cyber city": ["DLF Cyber City, Gurugram", 28.4949, 77.0895], bkc: ["Bandra Kurla Complex, Mumbai", 19.0653, 72.8687], hsr: ["HSR Layout, Bengaluru", 12.9121, 77.6446],
  koramangala: ["Koramangala, Bengaluru", 12.9352, 77.6245], attari: ["Attari, Amritsar", 31.6048, 74.5732],
};
const COLOURS = { incident: "#dc2626", device: "#0284c7", place: "#15803d", road_fix: "#b45309" };
let map, found, picked;

export function stopMap() { map?.remove(); map = found = picked = null; }

export const mapBox = (tall) => html`
  <form class="map-search" data-form="map-search"><label class="sr" for="map-q">Find a place</label><input id="map-q" name="q" placeholder="Find a street, area or city" autocomplete="off" /><button class="btn">Find</button></form>
  <p id="map-note" class="hint" role="status"></p><div id="map" class="map ${tall ? "tall" : ""}" role="region" aria-label="Map"></div>`;

export function drawMap(points, onPick) {
  stopMap();
  map = L.map("map", { zoomSnap: 0.5, maxZoom: 19 }).setView([22.59, 78.96], innerWidth < 600 ? 4 : 5);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
  for (const p of points) {
    L.circleMarker([p.lat, p.lon], { radius: 9, color: "#fff", weight: 2, fillColor: COLOURS[p.kind], fillOpacity: 0.95 }).addTo(map)
      .bindPopup(String(html`<strong>${p.title}</strong><br>${p.text}<br>${p.link ? html`<a href="${p.link}">Open</a> &middot; ` : ""}<a target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lon}">Street view</a>`));
  }
  if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lon])).pad(0.2), { maxZoom: 14 });
  if (onPick) map.on("click", (e) => {
    picked?.remove();
    picked = L.circleMarker(e.latlng, { radius: 8, color: "#fff", weight: 2, fillColor: "#7c3aed", fillOpacity: 1 }).addTo(map);
    onPick(+e.latlng.lat.toFixed(6), +e.latlng.wrap().lng.toFixed(6));
  });
}

export async function findPlace(q) {
  const note = $("#map-note"), low = q.trim().toLowerCase().replace(/^gk[\s-]*(1|2)$/, "gk $1");
  if (!low || !map) return;
  note.textContent = "Looking";
  let hit = PLACES[low];
  if (!hit) {
    try {
      const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`)).json();
      hit = r[0] && [r[0].display_name, +r[0].lat, +r[0].lon];
    } catch { note.textContent = "The place search is not available right now."; return; }
  }
  if (!hit) { note.textContent = "Not found. Try adding the city."; return; }
  found?.remove();
  map.setView([hit[1], hit[2]], 16);
  found = L.circleMarker([hit[1], hit[2]], { radius: 12, color: "#7c3aed", weight: 3, fill: false }).addTo(map);
  note.textContent = hit[0];
}
