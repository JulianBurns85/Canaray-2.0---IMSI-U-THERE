import React, { useEffect, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import OnboardingModal, { isOnboardingComplete } from "../components/OnboardingModal";
import { useCanary } from "../context/CanaryContext";
import { BASELINE_READY_AFTER } from "../lib/engine/baseline";
import { activePlace } from "../lib/places";
import { COLORS, styles } from "../ui";

export default function HomeScreen() {
  const {
    ready,
    memory,
    snapshot,
    assessment,
    learning,
    statusLabel,
    statusSummary,
    scanError,
    permissionGranted,
    lastScanTime,
    requestPermissions,
    scanNow,
    resetLearning,
  } = useCanary();
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    void isOnboardingComplete().then((done) => {
      if (!done) setShowOnboarding(true);
    });
  }, []);

  const place = activePlace(memory.places);
  const color = scanError
    ? COLORS.alert
    : learning
      ? COLORS.learning
      : COLORS[assessment?.level ?? "waiting"];
  const serving = snapshot?.cells.find((cell) => cell.serving);

  if (!ready) {
    return (
      <View style={[styles.screen, { alignItems: "center", justifyContent: "center" }]}>
        <Text style={styles.sub}>Opening Canary…</Text>
      </View>
    );
  }

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={[styles.card, { borderColor: color }]}>
          <Text style={styles.label}>{place.name.toUpperCase()}</Text>
          <Text style={[styles.title, { color, fontSize: 28 }]}>{statusLabel}</Text>
          <Text style={styles.sub}>{statusSummary}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>HOME LAB</Text>
          <Text style={styles.value}>
            {place.baseline.snapshotCount} of {BASELINE_READY_AFTER} scans learned
          </Text>
          <Text style={styles.sub}>
            {learning
              ? "Later scans stay unscored until this baseline is loaded."
              : "The home-lab baseline is loaded. New scans are scored against it."}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>SERVING CELL</Text>
          {serving ? (
            <>
              <Text style={styles.value}>
                {serving.rat} {serving.mcc}-{serving.mnc} cell {serving.cellId}
              </Text>
              <Text style={styles.sub}>
                Area {serving.area}
                {serving.rsrp !== undefined ? ` · RSRP ${serving.rsrp} dBm` : ""}
                {serving.rsrq !== undefined ? ` · RSRQ ${serving.rsrq} dB` : ""}
              </Text>
            </>
          ) : (
            <Text style={styles.sub}>No serving cell in the last scan.</Text>
          )}
          <Text style={styles.sub}>
            Last scan {lastScanTime ? lastScanTime.toLocaleTimeString("en-AU") : "—"}
          </Text>
          {scanError ? <Text style={styles.sub}>{scanError}</Text> : null}
        </View>

        {!permissionGranted && (
          <TouchableOpacity style={styles.button} onPress={() => void requestPermissions()}>
            <Text style={styles.buttonText}>Allow cell reads</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.button} onPress={() => void scanNow()}>
          <Text style={styles.buttonText}>Scan now</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => void resetLearning()}>
          <Text style={styles.buttonText}>Reset learning</Text>
        </TouchableOpacity>
        <Text style={styles.sub}>
          Canary reports indicators. It does not confirm a device, and it does not store GPS, IMSI, IMEI, or phone numbers.
        </Text>
      </ScrollView>
      <OnboardingModal visible={showOnboarding} onDone={() => setShowOnboarding(false)} />
    </>
  );
}
