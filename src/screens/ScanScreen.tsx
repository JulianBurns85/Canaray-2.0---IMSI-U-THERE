import React from "react";
import { ScrollView, Text, View } from "react-native";
import { useCanary } from "../context/CanaryContext";
import { chartFromTimeline } from "../lib/evidence";
import { bandLabel, signalQuality } from "../lib/radio";
import { styles } from "../ui";

export default function ScanScreen() {
  const { snapshot, memory, scanError } = useCanary();
  const chart = chartFromTimeline(memory.timeline);
  const serving = snapshot?.cells.find((cell) => cell.serving) ?? null;
  const neighbors = snapshot?.cells.filter((cell) => !cell.serving) ?? [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Cells</Text>
      <Text style={styles.sub}>
        Serving cell first, then neighbours. Band, signal, a short history, and handovers.
      </Text>

      {scanError && !snapshot ? (
        <Text style={styles.empty}>{scanError}</Text>
      ) : !snapshot ? (
        <Text style={styles.empty}>Waiting for the first phone scan.</Text>
      ) : (
        <>
          {serving && (
            <View style={styles.card}>
              <Text style={styles.label}>SERVING</Text>
              <Text style={styles.value}>
                {serving.rat} {serving.cellId} · {bandLabel(serving)}
              </Text>
              <Text style={styles.sub}>
                {serving.mcc}-{serving.mnc} area {serving.area}
                {serving.rsrp !== undefined ? ` · ${serving.rsrp} dBm` : ""}
                {signalQuality(serving.rsrp) ? ` · ${signalQuality(serving.rsrp)}` : ""}
              </Text>
            </View>
          )}
          {neighbors.length === 0 ? (
            <Text style={styles.sub}>No neighbour cells in this scan.</Text>
          ) : (
            neighbors.map((cell) => (
              <View key={`${cell.rat}-${cell.cellId}-${cell.area}`} style={styles.card}>
                <Text style={styles.label}>NEIGHBOUR</Text>
                <Text style={styles.value}>
                  {cell.rat} {cell.cellId} · {bandLabel(cell)}
                </Text>
                <Text style={styles.sub}>
                  {cell.mcc}-{cell.mnc} area {cell.area}
                  {cell.rsrp !== undefined ? ` · ${cell.rsrp} dBm` : ""}
                </Text>
              </View>
            ))
          )}
        </>
      )}

      <View style={styles.card}>
        <Text style={styles.label}>SIGNAL HISTORY</Text>
        {chart.samples.length === 0 ? (
          <Text style={styles.sub}>No saved serving-signal history yet.</Text>
        ) : (
          chart.samples.slice(-8).map((sample) => (
            <Text key={`${sample.at}-${sample.cellId}`} style={styles.sub}>
              {sample.cellId} · {sample.rsrp} dBm{sample.handover ? " · handover" : ""}
            </Text>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>HANDOVERS</Text>
        {chart.handovers.length === 0 ? (
          <Text style={styles.sub}>No handovers in the saved timeline.</Text>
        ) : (
          chart.handovers.slice(0, 8).map((item) => (
            <Text key={`${item.at}-${item.to}`} style={styles.sub}>
              {item.from} → {item.to}
            </Text>
          ))
        )}
      </View>
    </ScrollView>
  );
}
