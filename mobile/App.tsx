import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const DEFAULT_API_BASE = "https://api-make-india-safe.anchit-tandon.com";
const TABS = ["Home", "Map", "SOS", "Alerts", "Settings"] as const;
type TabName = (typeof TABS)[number];

type Advisory = {
  id: string;
  title: string;
  body?: string;
  message?: string;
  advisory_type?: string;
  severity?: string;
  city?: string;
  created_at?: string;
};

type MapFeature = {
  id?: string;
  title?: string;
  name?: string;
  category?: string;
  type?: string;
  city?: string;
  lat?: number;
  lon?: number;
};

const OFFLINE_HELPLINES = [
  { code: "112", label: "National Emergency" },
  { code: "100", label: "Police" },
  { code: "101", label: "Fire" },
  { code: "102", label: "Ambulance" },
  { code: "108", label: "Disaster / Trauma" },
  { code: "1098", label: "Childline" },
  { code: "1930", label: "Cyber Crime" },
];

export default function App() {
  const [tab, setTab] = useState<TabName>("Home");
  const [apiBase, setApiBase] = useState<string>(DEFAULT_API_BASE);
  const [city, setCity] = useState<string>("Noida");
  const [loading, setLoading] = useState<boolean>(false);
  const [statusLine, setStatusLine] = useState<string>("Connecting to citizen safety feed...");
  const [advisories, setAdvisories] = useState<Advisory[]>([]);
  const [mapItems, setMapItems] = useState<MapFeature[]>([]);
  const [alerts, setAlerts] = useState<Advisory[]>([]);
  const [reportType, setReportType] = useState<"road_hazard" | "public_safety_tip">("road_hazard");
  const [reportDesc, setReportDesc] = useState<string>("");
  const [sosMsg, setSosMsg] = useState<string>("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [pin, setPin] = useState<string>("");
  const [authMsg, setAuthMsg] = useState<string>("");

  const submitPhoneAuth = async () => {
    const cleanPhone = phone.replace(/\D+/g, "").slice(-10);
    if (cleanPhone.length !== 10) {
      setAuthMsg("Enter a valid 10-digit mobile number.");
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setAuthMsg("PIN must be exactly 4 digits.");
      return;
    }
    setAuthMsg(authMode === "signup" ? "Creating account..." : "Signing in...");
    try {
      const endpoint = authMode === "signup" ? "/api/auth/phone-signup" : "/api/auth/phone-login";
      const payload =
        authMode === "signup"
          ? { phone: cleanPhone, pin: pin.trim(), full_name: fullName.trim() || `User ${cleanPhone.slice(-4)}`, role: "citizen", jurisdiction: city }
          : { phone: cleanPhone, pin: pin.trim() };
      const res = await fetch(`${apiBase}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.access_token) {
        setAuthMsg(`Signed in as ${data.user?.full_name || cleanPhone} (+91 ${cleanPhone})`);
        setAuthMode("login");
      } else if (res.status === 404 || data.detail === "USER_NOT_FOUND") {
        setAuthMode("signup");
        setAuthMsg(`No account found for +91 ${cleanPhone}. Enter your Full Name above and tap Create Account to sign in right away.`);
      } else {
        setAuthMsg(data.detail || "Sign-in failed.");
      }
    } catch {
      setAuthMsg("Network unavailable. Offline helplines remain active.");
    }
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [feedRes, mapRes, alertRes] = await Promise.all([
        fetch(`${apiBase}/api/citizen/feed?city=${encodeURIComponent(city)}`),
        fetch(`${apiBase}/api/citizen/map?city=${encodeURIComponent(city)}`),
        fetch(`${apiBase}/api/citizen/alerts?city=${encodeURIComponent(city)}`),
      ]);
      if (feedRes.ok) {
        const fd = await feedRes.json();
        setAdvisories(fd.advisories || fd.items || []);
      }
      if (mapRes.ok) {
        const md = await mapRes.json();
        setMapItems(md.hazards || md.features || md.items || []);
      }
      if (alertRes.ok) {
        const ad = await alertRes.json();
        setAlerts(ad.alerts || ad.advisories || []);
      }
      setStatusLine(`Live citizen feed synced for ${city} (Raw CCTV locked private)`);
    } catch {
      setStatusLine("Offline mode: cached emergency helplines (112/100/101/108) active.");
    } finally {
      setLoading(false);
    }
  }, [apiBase, city]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const submitReport = async (isSos: boolean) => {
    setSosMsg(isSos ? "Sending emergency SOS signal..." : "Submitting hazard report...");
    try {
      const res = await fetch(`${apiBase}/api/citizen/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_type: isSos ? "sos" : reportType,
          is_sos: isSos,
          description: reportDesc.trim() || (isSos ? "Mobile citizen one-tap emergency SOS" : "Citizen road hazard report"),
          city,
          lat: 28.5355,
          lon: 77.391,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSosMsg(
          isSos
            ? `SOS received (${data.id || "logged"}). Call 112 immediately if in immediate danger.`
            : `Report submitted (${data.id || "logged"}) for command verification.`
        );
        setReportDesc("");
      } else {
        setSosMsg(data.detail || "Submission failed; call 112 for emergencies.");
      }
    } catch {
      setSosMsg("Network unavailable. Tap Call 112 directly below.");
    }
  };

  const dialHelpline = (code: string) => {
    Linking.openURL(`tel:${code}`).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Make India Safe</Text>
        <Text style={styles.sub}>{statusLine}</Text>
      </View>

      <ScrollView
        style={styles.body}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} />}
      >
        {loading && <ActivityIndicator size="small" color="#0f4c81" style={{ marginBottom: 10 }} />}

        {tab === "Home" && (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Government-Approved Public Advisories ({city})</Text>
              <Text style={styles.muted}>
                Controlled by the Government Public Visibility Panel. Raw CCTV, tactical operations, and unverified alerts are strictly excluded.
              </Text>
              {advisories.length === 0 ? (
                <Text style={styles.text}>No active public advisories for {city}. Pull down to refresh.</Text>
              ) : (
                advisories.map((a) => (
                  <View key={a.id} style={styles.item}>
                    <Text style={styles.badge}>{(a.severity || "advisory").toUpperCase()}</Text>
                    <Text style={styles.itemTitle}>{a.title}</Text>
                    <Text style={styles.text}>{a.body || a.message || ""}</Text>
                  </View>
                ))
              )}
            </View>
          </View>
        )}

        {tab === "Map" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Verified Road Hazards &amp; Safe Points ({city})</Text>
            {mapItems.length === 0 ? (
              <Text style={styles.text}>No active road closures or verified hazards reported in {city}.</Text>
            ) : (
              mapItems.map((m, idx) => (
                <View key={m.id || String(idx)} style={styles.item}>
                  <Text style={styles.itemTitle}>{m.title || m.name || "Verified Marker"}</Text>
                  <Text style={styles.muted}>
                    Type: {m.category || m.type || "hazard"} | Coords: {m.lat?.toFixed(4) ?? "--"}, {m.lon?.toFixed(4) ?? "--"}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {tab === "SOS" && (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>One-Tap Emergency SOS</Text>
              <TouchableOpacity style={styles.sosBtn} onPress={() => submitReport(true)}>
                <Text style={styles.sosText}>SEND EMERGENCY SOS</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.callBtn} onPress={() => dialHelpline("112")}>
                <Text style={styles.callText}>DIAL 112 NATIONAL EMERGENCY</Text>
              </TouchableOpacity>
              {!!sosMsg && <Text style={styles.statusBox}>{sosMsg}</Text>}
            </View>

            <View style={[styles.card, { marginTop: 12 }]}>
              <Text style={styles.cardTitle}>Report Road Hazard or Safety Tip</Text>
              <View style={styles.row}>
                {(["road_hazard", "public_safety_tip"] as const).map((rt) => (
                  <TouchableOpacity
                    key={rt}
                    style={[styles.chip, reportType === rt && styles.chipActive]}
                    onPress={() => setReportType(rt)}
                  >
                    <Text style={[styles.chipText, reportType === rt && styles.chipTextActive]}>
                      {rt === "road_hazard" ? "Road Hazard" : "Safety Tip"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Describe location and observable issue..."
                placeholderTextColor="#64748b"
                value={reportDesc}
                onChangeText={setReportDesc}
                multiline
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={() => submitReport(false)}>
                <Text style={styles.primaryBtnText}>Submit for Command Verification</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {tab === "Alerts" && (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Civil-Defense Broadcasts</Text>
              {alerts.length === 0 ? (
                <Text style={styles.text}>No active civil-defense emergencies in {city}.</Text>
              ) : (
                alerts.map((al) => (
                  <View key={al.id} style={styles.item}>
                    <Text style={styles.itemTitle}>{al.title}</Text>
                    <Text style={styles.text}>{al.body || al.message || ""}</Text>
                  </View>
                ))
              )}
            </View>
            <View style={[styles.card, { marginTop: 12 }]}>
              <Text style={styles.cardTitle}>Offline Emergency Helplines (Tap to Call)</Text>
              {OFFLINE_HELPLINES.map((h) => (
                <TouchableOpacity key={h.code} style={styles.helplineRow} onPress={() => dialHelpline(h.code)}>
                  <Text style={styles.itemTitle}>{h.label}</Text>
                  <Text style={styles.badge}>{h.code}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {tab === "Settings" && (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Mobile Number &amp; 4-Digit PIN Sign In</Text>
              <View style={styles.row}>
                <TouchableOpacity style={[styles.chip, authMode === "login" && styles.chipActive]} onPress={() => setAuthMode("login")}>
                  <Text style={[styles.chipText, authMode === "login" && styles.chipTextActive]}>Sign In</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.chip, authMode === "signup" && styles.chipActive]} onPress={() => setAuthMode("signup")}>
                  <Text style={[styles.chipText, authMode === "signup" && styles.chipTextActive]}>Set 4-Digit PIN</Text>
                </TouchableOpacity>
              </View>
              {authMode === "signup" && (
                <TextInput style={[styles.input, { marginBottom: 8 }]} value={fullName} onChangeText={setFullName} placeholder="Full Name" />
              )}
              <TextInput
                style={[styles.input, { marginBottom: 8 }]}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                maxLength={14}
                placeholder="10-digit Mobile Number"
              />
              <TextInput
                style={styles.input}
                value={pin}
                onChangeText={setPin}
                keyboardType="number-pad"
                maxLength={4}
                secureTextEntry
                placeholder="4-Digit PIN"
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={submitPhoneAuth}>
                <Text style={styles.primaryBtnText}>{authMode === "signup" ? "Create Account & Set PIN" : "Sign In with Mobile + PIN"}</Text>
              </TouchableOpacity>
              {!!authMsg && <Text style={styles.statusBox}>{authMsg}</Text>}
            </View>

            <View style={[styles.card, { marginTop: 12 }]}>
              <Text style={styles.cardTitle}>City, API &amp; Privacy Controls</Text>
              <Text style={styles.label}>City / Jurisdiction</Text>
              <TextInput style={styles.input} value={city} onChangeText={setCity} />
              <Text style={styles.label}>Backend API URL</Text>
              <TextInput style={styles.input} value={apiBase} onChangeText={setApiBase} autoCapitalize="none" />
              <TouchableOpacity style={styles.primaryBtn} onPress={fetchData}>
                <Text style={styles.primaryBtnText}>Save &amp; Sync Feed</Text>
              </TouchableOpacity>
              <Text style={[styles.muted, { marginTop: 12 }]}>
                Hard-isolated from Look After Your Kids. Location is used only when checking local advisories or sending SOS.
              </Text>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <TouchableOpacity key={t} style={styles.tabBtn} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f4f6f9" },
  header: { backgroundColor: "#0f172a", padding: 16 },
  title: { color: "#fff", fontSize: 18, fontWeight: "700" },
  sub: { color: "#cbd5e1", fontSize: 12, marginTop: 3 },
  body: { flex: 1, padding: 16 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#e2e8f0" },
  cardTitle: { fontSize: 16, fontWeight: "700", marginBottom: 8, color: "#0f172a" },
  text: { fontSize: 14, color: "#334155", lineHeight: 20 },
  muted: { fontSize: 12, color: "#64748b", marginBottom: 8 },
  item: { borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingTop: 10, marginTop: 10 },
  itemTitle: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  badge: { alignSelf: "flex-start", backgroundColor: "#dbeafe", color: "#1d4ed8", fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginBottom: 4 },
  sosBtn: { backgroundColor: "#b91c1c", padding: 16, borderRadius: 10, alignItems: "center", marginVertical: 8 },
  sosText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  callBtn: { backgroundColor: "#0f172a", padding: 13, borderRadius: 10, alignItems: "center", marginBottom: 8 },
  callText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  statusBox: { backgroundColor: "#fef3c7", color: "#92400e", padding: 10, borderRadius: 8, marginTop: 6, fontSize: 13 },
  row: { flexDirection: "row", gap: 8, marginBottom: 10 },
  chip: { flex: 1, padding: 9, borderRadius: 8, borderWidth: 1, borderColor: "#cbd5e1", alignItems: "center" },
  chipActive: { backgroundColor: "#0f4c81", borderColor: "#0f4c81" },
  chipText: { fontSize: 13, fontWeight: "600", color: "#334155" },
  chipTextActive: { color: "#fff" },
  label: { fontSize: 12, fontWeight: "700", color: "#475569", marginTop: 8, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, padding: 10, fontSize: 14, color: "#0f172a", backgroundColor: "#f8fafc" },
  primaryBtn: { backgroundColor: "#0f4c81", padding: 12, borderRadius: 8, alignItems: "center", marginTop: 10 },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  helplineRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#e2e8f0" },
  tabBar: { flexDirection: "row", backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingVertical: 10 },
  tabBtn: { flex: 1, alignItems: "center" },
  tabText: { fontSize: 12, color: "#64748b", fontWeight: "600" },
  tabActive: { color: "#0f4c81", fontWeight: "800" },
});
