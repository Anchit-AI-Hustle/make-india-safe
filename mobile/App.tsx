import React, { useCallback, useEffect, useState } from "react";
import * as Location from "expo-location";
import { ActivityIndicator, AppState, Linking, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

// The same public API as the website. Configurable via EXPO_PUBLIC_API_URL for staging/local testing.
const API = process.env.EXPO_PUBLIC_API_URL || "https://make-india-safe.anchit-tandon.com/api/v1";
const TABS = ["Notices", "Report", "Sahayak", "Call"] as const;
type TabName = (typeof TABS)[number];
type Notice = { id: string; title: string; message: string; level: "danger" | "caution" | "info"; area: string; publishedAt: number };
type SpocPublicItem = { id: string; triggerKey: string; severity: string; place: string; summary: string; stateVersion: number };
type PublicData = { show: { advisories: boolean; reports: boolean }; advisories: Notice[]; categories: { id: string; label: string }[]; areas: { id: string; name: string; area: string }[]; needsSetup: boolean };
const LEVEL = { danger: "Danger", caution: "Take care", info: "For information" };
const HELPLINES = [["112", "All emergencies"], ["100", "Police"], ["101", "Fire"], ["108", "Ambulance"], ["1098", "Child helpline"], ["1930", "Cyber crime"]] as const;
const call = (n: string) => { Linking.openURL(`tel:${n}`).catch(() => {}); };

export default function App() {
  const [tab, setTab] = useState<TabName>("Notices"), [data, setData] = useState<PublicData | null>(null), [spocFeed, setSpocFeed] = useState<SpocPublicItem[]>([]), [error, setError] = useState(""), [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/public`); if (!r.ok) throw new Error(); setData(await r.json()); setError("");
      fetch(`${API}/public/spoc-feed`).then((x) => x.ok ? x.json() : { cases: [] }).then((j) => setSpocFeed(Array.isArray(j.cases) ? j.cases : [])).catch(() => {});
    }
    catch { setError("Notices could not be loaded. The numbers under Call still work."); } finally { setLoading(false); }
  }, []);
  const [code, setCode] = useState("");
  useEffect(() => { load(); const s = AppState.addEventListener("change", (a) => { if (a === "active") load(); }); return () => s.remove(); }, [load]);
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}><Text style={styles.title} accessibilityRole="header">Make India Safe (India Only)</Text><Text style={styles.sub}>This app does not replace 112. In an emergency, call.</Text></View>
      <ScrollView style={styles.body} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
        <TouchableOpacity style={styles.callBtn} accessibilityRole="button" onPress={() => call("112")}><Text style={styles.callText}>Call 112</Text></TouchableOpacity>
        {!!error && <Text style={styles.statusBox} accessibilityLiveRegion="polite">{error}</Text>}
        {loading && !data && <ActivityIndicator size="small" color="#0f4c81" />}
        {tab === "Notices" && data && <Notices data={data} spocFeed={spocFeed} />}
        {tab === "Report" && data && <Report data={data} code={code} onSent={setCode} />}
        {tab === "Sahayak" && <AgentTab />}
        {tab === "Call" && <View style={styles.card}><Text style={styles.cardTitle}>Emergency numbers</Text>{HELPLINES.map(([n, l]) => <TouchableOpacity key={n} style={styles.helplineRow} accessibilityRole="button" accessibilityLabel={`Call ${n}, ${l}`} onPress={() => call(n)}><Text style={styles.text}>{l}</Text><Text style={styles.itemTitle}>{n}</Text></TouchableOpacity>)}</View>}
      </ScrollView>
      <View style={styles.tabBar} accessibilityRole="tablist">{TABS.map((t) => <TouchableOpacity key={t} style={styles.tabBtn} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)}><Text style={[styles.tabText, tab === t && styles.tabActive]}>{t}</Text></TouchableOpacity>)}</View>
    </SafeAreaView>
  );
}

function Notices({ data, spocFeed }: { data: PublicData; spocFeed: SpocPublicItem[] }) {
  return <View style={{ gap: 12 }}>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Dual-Cam SPOC Published Feed (India Only)</Text>
      <Text style={styles.muted}>Rig: dual_cam_paired (blind_spot_flag: true). Two directional cameras only, not 360-degree coverage. Only SPOC-approved advisories appear below.</Text>
      {!spocFeed.length ? <Text style={styles.text}>No SPOC-approved dual-cam advisories are published right now.</Text>
        : spocFeed.map((s) => <View key={s.id} style={styles.item}><Text style={styles.badge}>{s.severity} | v{s.stateVersion}</Text><Text style={styles.itemTitle}>{s.place}</Text><Text style={styles.text}>{s.summary}</Text></View>)}
    </View>
    <View style={styles.card}><Text style={styles.cardTitle}>Safety notices</Text>
      {data.needsSetup ? <Text style={styles.text}>This service is not set up yet. Please do not rely on it.</Text> : !data.show.advisories ? <Text style={styles.text}>No notices are being published here yet.</Text> : !data.advisories.length ? <Text style={styles.text}>There are no active notices.</Text>
        : data.advisories.map((a) => <View key={a.id} style={styles.item}><Text style={styles.badge}>{LEVEL[a.level]}{a.area ? `, ${a.area}` : ""}</Text><Text style={styles.itemTitle}>{a.title}</Text><Text style={styles.text}>{a.message}</Text></View>)}
    </View>
  </View>;
}

function Report({ data, code, onSent }: { data: PublicData; code: string; onSent: (code: string) => void }) {
  const [category, setCategory] = useState(""), [orgId, setOrg] = useState(data.areas.length === 1 ? data.areas[0].id : ""), [description, setDescription] = useState(""), [place, setPlace] = useState(""), [pos, setPos] = useState<{ lat: number; lon: number } | null>(null), [say, setSay] = useState(""), [busy, setBusy] = useState(false);
  const [trackCode, setTrackCode] = useState(code), [trackStatus, setTrackStatus] = useState(""), [tracking, setTracking] = useState(false);

  const checkStatus = async () => {
    const clean = trackCode.trim();
    if (clean.length < 6) return setTrackStatus("Enter a valid report code.");
    setTracking(true);
    try {
      const r = await fetch(`${API}/public/reports/${encodeURIComponent(clean)}`);
      const j = await r.json();
      if (!r.ok) setTrackStatus(j.error ?? "No report matched that code.");
      else setTrackStatus(`${j.status}`);
    } catch {
      setTrackStatus("Could not check status right now.");
    } finally {
      setTracking(false);
    }
  };

  if (!data.show.reports || !data.areas.length) return <View style={styles.card}><Text style={styles.cardTitle}>Report a danger</Text><Text style={styles.text}>Reports are not being accepted here yet. Call 112 for an emergency, or 100 to reach the police.</Text></View>;
  const locate = async () => {
    const p = await Location.requestForegroundPermissionsAsync(); if (!p.granted) return setSay("Location is not allowed. Describe the place instead.");
    try { const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); setPos({ lat: l.coords.latitude, lon: l.coords.longitude }); setSay("Your position will be sent with this report."); } catch { setSay("Your position is not available. Describe the place instead."); }
  };
  const send = async () => {
    if (!category || !orgId || description.trim().length < 10 || place.trim().length < 2) return setSay("Choose what you saw and who should receive it, then describe it and say where it is.");
    setBusy(true);
    try {
      const r = await fetch(`${API}/public/reports`, { method: "POST", headers: { "Content-Type": "application/json", "x-mis": "1" }, body: JSON.stringify({ orgId, category, description: description.trim(), place: place.trim(), contact: "", lat: pos?.lat ?? null, lon: pos?.lon ?? null }) }), j = await r.json();
      if (!r.ok) setSay(j.error ?? "The report was not sent. Try again."); else { onSent(j.code); setTrackCode(j.code); setSay(""); setDescription(""); setPlace(""); setPos(null); }
    } catch { setSay("There is no connection, so the report was not sent."); } finally { setBusy(false); }
  };
  const pick = (list: { id: string; label: string }[], value: string, set: (v: string) => void) => <View style={styles.row}>{list.map((x) => <TouchableOpacity key={x.id} style={[styles.chip, value === x.id && styles.chipActive]} accessibilityRole="radio" accessibilityState={{ checked: value === x.id }} onPress={() => set(x.id)}><Text style={[styles.chipText, value === x.id && styles.chipTextActive]}>{x.label}</Text></TouchableOpacity>)}</View>;
  return <View style={{ gap: 12 }}>
    <View style={styles.card}><Text style={styles.cardTitle}>Report a danger</Text><Text style={styles.muted}>For something that is not an emergency. Reports are not watched every minute.</Text>
      <Text style={styles.label}>What did you see?</Text>{pick(data.categories, category, setCategory)}
      <Text style={styles.label}>Who should receive this?</Text>{pick(data.areas.map((a) => ({ id: a.id, label: a.name })), orgId, setOrg)}
      <Text style={styles.label}>Describe it</Text><TextInput style={styles.input} accessibilityLabel="Describe it" value={description} onChangeText={setDescription} multiline maxLength={2000} />
      <Text style={styles.label}>Where is it?</Text><TextInput style={styles.input} accessibilityLabel="Where is it?" value={place} onChangeText={setPlace} maxLength={160} />
      <TouchableOpacity style={[styles.chip, { marginTop: 10 }]} accessibilityRole="button" onPress={locate}><Text style={styles.chipText}>{pos ? "Position added" : "Add my position"}</Text></TouchableOpacity>
      <TouchableOpacity style={styles.primaryBtn} accessibilityRole="button" disabled={busy} onPress={send}><Text style={styles.primaryBtnText}>{busy ? "Sending" : "Send report"}</Text></TouchableOpacity>
      {!!code && <Text selectable style={styles.statusBox}>Your report was sent. Keep this code: {code}</Text>}
      {!!say && <Text style={styles.statusBox} accessibilityLiveRegion="polite">{say}</Text>}
    </View>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Follow a report</Text>
      <Text style={styles.label}>Report code</Text>
      <TextInput style={styles.input} accessibilityLabel="Report code" value={trackCode} onChangeText={setTrackCode} autoCapitalize="characters" maxLength={40} />
      <TouchableOpacity style={styles.primaryBtn} accessibilityRole="button" disabled={tracking} onPress={checkStatus}><Text style={styles.primaryBtnText}>{tracking ? "Checking" : "Check status"}</Text></TouchableOpacity>
      {!!trackStatus && <Text style={styles.statusBox} accessibilityLiveRegion="polite">{trackStatus}</Text>}
    </View>
  </View>;
}

function AgentTab() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([]);

  const ask = async (raw?: string) => {
    const q = (raw ?? input).trim();
    if (!q) return;
    setInput("");
    setBusy(true);
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    try {
      const r = await fetch(`${API}/agent/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-mis": "1" },
        body: JSON.stringify({ ...(sessionId ? { sessionId } : {}), contextType: "public", mode: "chat", language: "en-IN", message: q }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMessages((prev) => [...prev, { role: "assistant", text: j.error ?? "Agent could not reply right now." }]);
      } else {
        setSessionId(j.sessionId);
        if (j.emergencyFlag) setEmergency(true);
        setMessages((prev) => [...prev, { role: "assistant", text: j.reply }]);
      }
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: "No connection. For emergencies, call 112." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Suraksha Sahayak</Text>
      <Text style={styles.muted}>Ask about AI detection accuracy, BSA Sec 63 evidence rules, MV Act / BNS sections, or safety steps. Does not replace 112.</Text>
      {emergency && (
        <TouchableOpacity style={[styles.callBtn, { backgroundColor: "#b91c1c" }]} accessibilityRole="button" onPress={() => call("112")}>
          <Text style={styles.callText}>Emergency detected: Call 112 now</Text>
        </TouchableOpacity>
      )}
      <View style={styles.row}>
        {["How accurate are the AI detectors?", "Explain BSA Sec 63", "MV Act Sec 184 rules"].map((p) => (
          <TouchableOpacity key={p} style={styles.chip} disabled={busy} onPress={() => ask(p)}>
            <Text style={styles.chipText}>{p}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {messages.map((m, idx) => (
        <View key={idx} style={[styles.item, { backgroundColor: m.role === "user" ? "#e0f2fe" : "#f8fafc", padding: 10, borderRadius: 8 }]}>
          <Text style={styles.itemTitle}>{m.role === "user" ? "You" : "Suraksha Sahayak"}</Text>
          <Text style={styles.text}>{m.text}</Text>
        </View>
      ))}
      <TextInput style={[styles.input, { marginTop: 10 }]} accessibilityLabel="Ask the Suraksha Sahayak" placeholder="Ask about assessment findings or safety rules..." value={input} onChangeText={setInput} maxLength={1000} />
      <TouchableOpacity style={styles.primaryBtn} accessibilityRole="button" disabled={busy || !input.trim()} onPress={() => ask()}>
        <Text style={styles.primaryBtnText}>{busy ? "Thinking..." : "Ask Agent"}</Text>
      </TouchableOpacity>
    </View>
  );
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
