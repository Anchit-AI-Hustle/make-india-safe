import React, { useCallback, useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import { ActivityIndicator, AppState, Linking, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

// The public side only: it needs no account and shows just what staff have published.
const API = (process.env.EXPO_PUBLIC_API_URL ?? "https://make-india-safe.anchit-tandon.com").replace(/\/$/, "");
const TABS = ["Alerts", "Report", "Call"] as const;
type TabName = (typeof TABS)[number];
type Advisory = { id: string; title: string; body: string; severity: string; city: string };
type Hazard = { category: string; city: string; note?: string };
type Sent = { tracking_code: string; message: string };
const LEVEL: Record<string, string> = { critical: "Emergency", high: "Serious", advisory: "Advice", info: "Information" };
const KINDS = [["road_hazard", "Road hazard or crash"], ["waterlogging", "Water on the road or flooding"], ["public_safety_tip", "Another safety problem"], ["sos", "Someone needs help now"]] as const;
const HELPLINES = [["112", "All emergencies"], ["100", "Police"], ["101", "Fire"], ["108", "Ambulance"], ["1098", "Child helpline"], ["181", "Women helpline"], ["1930", "Cyber crime"]] as const;
const call = (n: string) => { Linking.openURL(`tel:${n}`).catch(() => {}); };

/** Throws a message that can be shown. A web page in place of an answer means there is no service behind the address. */
async function api<T>(path: string, body?: object, key?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API + path, body ? { method: "POST", headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) }, body: JSON.stringify(body) } : undefined);
  } catch { throw new Error("There is no connection to the service."); }
  if (!(r.headers.get("content-type") ?? "").includes("json")) throw new Error("The service cannot be reached right now.");
  const data = await r.json();
  if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Check what you entered and try again.");
  return data as T;
}

export default function App() {
  const [tab, setTab] = useState<TabName>("Alerts"), [advisories, setAdvisories] = useState<Advisory[] | null>(null), [hazards, setHazards] = useState<Hazard[]>([]), [error, setError] = useState(""), [loading, setLoading] = useState(false), [sent, setSent] = useState<Sent | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [feed, map] = await Promise.all([api<{ advisories: Advisory[] }>("/api/citizen/feed"), api<{ verified_public_incidents: Hazard[] }>("/api/citizen/map")]);
      setAdvisories(feed.advisories); setHazards(map.verified_public_incidents); setError("");
    } catch (e) { setError(`${(e as Error).message} The numbers under Call still work.`); } finally { setLoading(false); }
  }, []);
  // An alert can be withdrawn at any time, so the list is fetched again whenever the app comes back to the front.
  useEffect(() => { load(); const s = AppState.addEventListener("change", (a) => { if (a === "active") load(); }); return () => s.remove(); }, [load]);
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}><Text style={styles.title} accessibilityRole="header">Make India Safe</Text><Text style={styles.sub}>This app does not replace 112. In an emergency, call.</Text></View>
      <ScrollView style={styles.body} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
        <TouchableOpacity style={styles.callBtn} accessibilityRole="button" onPress={() => call("112")}><Text style={styles.callText}>Call 112</Text></TouchableOpacity>
        {!!error && <Text style={styles.statusBox} accessibilityLiveRegion="polite">{error}</Text>}
        {loading && !advisories && <ActivityIndicator size="small" color="#0f4c81" />}
        {tab === "Alerts" && advisories && <Alerts advisories={advisories} hazards={hazards} />}
        {tab === "Report" && <Report sent={sent} onSent={setSent} />}
        {tab === "Call" && <View style={styles.card}><Text style={styles.cardTitle}>Emergency numbers</Text>{HELPLINES.map(([n, l]) => <TouchableOpacity key={n} style={styles.helplineRow} accessibilityRole="button" accessibilityLabel={`Call ${n}, ${l}`} onPress={() => call(n)}><Text style={styles.text}>{l}</Text><Text style={styles.itemTitle}>{n}</Text></TouchableOpacity>)}</View>}
      </ScrollView>
      <View style={styles.tabBar} accessibilityRole="tablist">{TABS.map((t) => <TouchableOpacity key={t} style={styles.tabBtn} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)}><Text style={[styles.tabText, tab === t && styles.tabActive]}>{t}</Text></TouchableOpacity>)}</View>
    </SafeAreaView>
  );
}

function Alerts({ advisories, hazards }: { advisories: Advisory[]; hazards: Hazard[] }) {
  return <View style={styles.card}><Text style={styles.cardTitle}>Official alerts</Text>
    {!advisories.length && !hazards.length && <Text style={styles.text}>There are no official alerts right now.</Text>}
    {advisories.map((a) => <View key={a.id} style={styles.item}><Text style={styles.badge}>{LEVEL[a.severity] ?? "Alert"}, {a.city}</Text><Text style={styles.itemTitle}>{a.title}</Text><Text style={styles.text}>{a.body}</Text></View>)}
    {hazards.map((h, i) => <View key={i} style={styles.item}><Text style={styles.badge}>Verified, {h.city}</Text><Text style={styles.itemTitle}>{h.category}</Text>{!!h.note && <Text style={styles.text}>{h.note}</Text>}</View>)}
  </View>;
}

function Report({ sent, onSent }: { sent: Sent | null; onSent: (sent: Sent) => void }) {
  const [kind, setKind] = useState(""), [description, setDescription] = useState(""), [city, setCity] = useState(""), [pos, setPos] = useState<{ lat: number; lon: number } | null>(null), [say, setSay] = useState(""), [busy, setBusy] = useState(false);
  const key = useRef(""); // the same key on a retry, so one report is never stored twice
  const locate = async () => {
    const p = await Location.requestForegroundPermissionsAsync(); if (!p.granted) return setSay("Location is not allowed. Describe the place instead.");
    try { const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); setPos({ lat: l.coords.latitude, lon: l.coords.longitude }); setSay("Your position will be sent with this report."); } catch { setSay("Your position is not available. Describe the place instead."); }
  };
  const send = async () => {
    if (!kind || description.trim().length < 3) return setSay("Choose what it is, then describe what you saw and where.");
    setBusy(true); key.current ||= `m-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    try {
      onSent(await api<Sent>("/api/citizen/reports", { report_type: kind, description: description.trim(), ...(city.trim() ? { city: city.trim() } : {}), ...(pos ?? {}) }, key.current));
      key.current = ""; setSay(""); setDescription(""); setPos(null);
    } catch (e) { setSay(`${(e as Error).message} The report was not confirmed.`); } finally { setBusy(false); }
  };
  return <View style={styles.card}><Text style={styles.cardTitle}>Report something</Text><Text style={styles.muted}>This is not an emergency call, and a report can take time to be read.</Text>
    <Text style={styles.label}>What is it?</Text>
    <View style={styles.row}>{KINDS.map(([id, label]) => <TouchableOpacity key={id} style={[styles.chip, kind === id && styles.chipActive]} accessibilityRole="radio" accessibilityState={{ checked: kind === id }} onPress={() => setKind(id)}><Text style={[styles.chipText, kind === id && styles.chipTextActive]}>{label}</Text></TouchableOpacity>)}</View>
    {kind === "sos" && <Text style={styles.statusBox}>Call 112 first. Nobody is sent out because of this report alone.</Text>}
    <Text style={styles.label}>What did you see, and where?</Text><TextInput style={styles.input} accessibilityLabel="What did you see, and where?" value={description} onChangeText={setDescription} multiline maxLength={1000} />
    <Text style={styles.label}>City (optional)</Text><TextInput style={styles.input} accessibilityLabel="City, optional" value={city} onChangeText={setCity} maxLength={80} />
    <TouchableOpacity style={[styles.chip, { marginTop: 10 }]} accessibilityRole="button" onPress={locate}><Text style={styles.chipText}>{pos ? "Position added" : "Add my position"}</Text></TouchableOpacity>
    <TouchableOpacity style={styles.primaryBtn} accessibilityRole="button" disabled={busy} onPress={send}><Text style={styles.primaryBtnText}>{busy ? "Sending" : "Send report"}</Text></TouchableOpacity>
    {!!sent && <Text selectable style={styles.statusBox}>Received. Keep this code to check it on the website: {sent.tracking_code}{"\n"}{sent.message}</Text>}
    {!!say && <Text style={styles.statusBox} accessibilityLiveRegion="polite">{say}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f4f6f9" },
  header: { backgroundColor: "#0f172a", padding: 16 },
  title: { color: "#fff", fontSize: 18, fontWeight: "700" },
  sub: { color: "#cbd5e1", fontSize: 13, marginTop: 3 },
  body: { flex: 1, padding: 16 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#e2e8f0" },
  cardTitle: { fontSize: 16, fontWeight: "700", marginBottom: 8, color: "#0f172a" },
  text: { fontSize: 14, color: "#334155", lineHeight: 20 },
  muted: { fontSize: 13, color: "#475569", marginBottom: 8 },
  item: { borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingTop: 10, marginTop: 10 },
  itemTitle: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  badge: { alignSelf: "flex-start", backgroundColor: "#dbeafe", color: "#1d4ed8", fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginBottom: 4 },
  callBtn: { backgroundColor: "#0f172a", padding: 13, borderRadius: 10, alignItems: "center", marginBottom: 8 },
  callText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  statusBox: { backgroundColor: "#fef3c7", color: "#92400e", padding: 10, borderRadius: 8, marginTop: 6, fontSize: 13 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 14, minHeight: 44, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "#cbd5e1", alignItems: "center" },
  chipActive: { backgroundColor: "#0f4c81", borderColor: "#0f4c81" },
  chipText: { fontSize: 13, fontWeight: "600", color: "#334155" },
  chipTextActive: { color: "#fff" },
  label: { fontSize: 12, fontWeight: "700", color: "#475569", marginTop: 8, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, padding: 10, fontSize: 14, color: "#0f172a", backgroundColor: "#f8fafc" },
  primaryBtn: { backgroundColor: "#0f4c81", padding: 12, borderRadius: 8, alignItems: "center", marginTop: 10 },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  helplineRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#e2e8f0" },
  tabBar: { flexDirection: "row", backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingBottom: 6 },
  tabBtn: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48 },
  tabText: { fontSize: 14, color: "#475569", fontWeight: "600" },
  tabActive: { color: "#0f4c81", fontWeight: "800" },
});
