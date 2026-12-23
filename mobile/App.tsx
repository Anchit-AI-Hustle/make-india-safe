import React, { useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

const API_BASE = "https://api-make-india-safe.anchit-tandon.com";
const TABS = ["Home", "Map", "SOS", "Alerts", "Settings"] as const;
type TabName = (typeof TABS)[number];

export default function App() {
  const [tab, setTab] = useState<TabName>("Home");
  const [sosMsg, setSosMsg] = useState<string>("");

  const sendSos = async () => {
    setSosMsg("Sending SOS signal...");
    try {
      const res = await fetch(`${API_BASE}/api/citizen/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_type: "sos",
          is_sos: true,
          description: "Mobile citizen one-tap SOS",
          city: "Noida",
          lat: 28.5355,
          lon: 77.391,
        }),
      });
      const data = await res.json();
      setSosMsg(res.ok ? `SOS received (${data.id}). Call 112 immediately.` : data.detail || "SOS failed; dial 112.");
    } catch {
      setSosMsg("Offline. Please dial 112 directly.");
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Make India Safe</Text>
        <Text style={styles.sub}>Citizen Safety App - Helplines: 112 / 100 / 101 / 108</Text>
      </View>

      <ScrollView style={styles.body}>
        {tab === "Home" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Public Safety Feed</Text>
            <Text style={styles.text}>Shows only government-approved public advisories and verified hazards. Raw CCTV and tactical layers are hard-locked private.</Text>
          </View>
        )}
        {tab === "Map" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Safe-Route &amp; Hazard Map</Text>
            <Text style={styles.text}>Connects to /api/citizen/map for verified road closures, crash zones, hospitals, and shelters.</Text>
          </View>
        )}
        {tab === "SOS" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>One-Tap Emergency SOS</Text>
            <TouchableOpacity style={styles.sosBtn} onPress={sendSos}>
              <Text style={styles.sosText}>SEND SOS</Text>
            </TouchableOpacity>
            {!!sosMsg && <Text style={styles.text}>{sosMsg}</Text>}
          </View>
        )}
        {tab === "Alerts" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Civil-Defense Alerts &amp; Helplines</Text>
            <Text style={styles.text}>112 National Emergency | 100 Police | 101 Fire | 102 Ambulance | 108 Disaster | 1098 Childline | 1930 Cyber Crime</Text>
          </View>
        )}
        {tab === "Settings" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Privacy &amp; Settings</Text>
            <Text style={styles.text}>Hard-isolated from family apps. Opt-in city radius only. Account deletion available via /api/citizen/account.</Text>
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
  sub: { color: "#cbd5e1", fontSize: 12, marginTop: 2 },
  body: { flex: 1, padding: 16 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#e2e8f0" },
  cardTitle: { fontSize: 16, fontWeight: "700", marginBottom: 8, color: "#0f172a" },
  text: { fontSize: 14, color: "#334155", lineHeight: 20 },
  sosBtn: { backgroundColor: "#b91c1c", padding: 16, borderRadius: 10, alignItems: "center", marginVertical: 12 },
  sosText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  tabBar: { flexDirection: "row", backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingVertical: 10 },
  tabBtn: { flex: 1, alignItems: "center" },
  tabText: { fontSize: 12, color: "#64748b", fontWeight: "600" },
  tabActive: { color: "#0f4c81", fontWeight: "800" },
});
