import React from "react";
import { ScrollView, Share, Text, TouchableOpacity, View } from "react-native";
import { useCanary } from "../context/CanaryContext";
import { caseFile, timeEvidence } from "../lib/evidence";
import type { FindingReview } from "../lib/engine/types";
import { styles } from "../ui";

const REVIEWS: FindingReview[] = ["unexplained", "travel", "new-local-tower", "expected"];

export default function HistoryScreen() {
  const { memory, markFinding } = useCanary();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Timeline and findings</Text>
      <Text style={styles.sub}>Every saved scan stays here, including clear scans.</Text>

      <Text style={styles.label}>FINDINGS</Text>
      {memory.findings.length === 0 ? (
        <Text style={styles.empty}>No findings recorded.</Text>
      ) : (
        memory.findings.map((finding) => (
          <View key={finding.id} style={styles.card}>
            <Text style={styles.value}>{finding.title}</Text>
            <Text style={styles.sub}>{finding.detail}</Text>
            {timeEvidence(memory.timeline, finding).map((line) => (
              <Text key={line} style={styles.sub}>
                {line}
              </Text>
            ))}
            <Text style={styles.label}>REVIEW · {finding.review}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {REVIEWS.map((review) => (
                <TouchableOpacity
                  key={review}
                  style={styles.button}
                  onPress={() => void markFinding(finding.id, review)}
                >
                  <Text style={styles.buttonText}>{review}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={styles.button}
              onPress={() =>
                void Share.share({
                  message: JSON.stringify(caseFile(finding, memory.timeline), null, 2),
                })
              }
            >
              <Text style={styles.buttonText}>Export case file</Text>
            </TouchableOpacity>
          </View>
        ))
      )}

      <Text style={styles.label}>TIMELINE</Text>
      {memory.timeline.length === 0 ? (
        <Text style={styles.empty}>No scans saved yet.</Text>
      ) : (
        [...memory.timeline].reverse().map((scan) => {
          const serving = scan.snapshot.cells.find((cell) => cell.serving);
          return (
            <View key={scan.snapshot.id} style={styles.card}>
              <Text style={styles.value}>
                {scan.level} · {scan.placeName}
              </Text>
              <Text style={styles.sub}>{scan.snapshot.capturedAt}</Text>
              <Text style={styles.sub}>
                {serving
                  ? `${serving.rat} ${serving.cellId} · ${scan.snapshot.cells.length} cells`
                  : "No serving cell"}
              </Text>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
