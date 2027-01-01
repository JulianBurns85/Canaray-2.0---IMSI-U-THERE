import { StyleSheet } from "react-native";
import type { Assessment } from "./lib/engine/types";

export const COLORS: Record<Assessment["level"] | "learning" | "waiting", string> = {
  clear: "#00D68F",
  hold: "#FFD166",
  new: "#FFD166",
  watch: "#FFD166",
  drift: "#FF8C42",
  spoof: "#FF8C42",
  elevated: "#FF8C42",
  alert: "#EF233C",
  learning: "#4A9EFF",
  waiting: "#666666",
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0A0A0A" },
  content: { padding: 16, gap: 12 },
  title: { color: "#E8E8E8", fontSize: 18, fontFamily: "monospace", fontWeight: "700" },
  sub: { color: "#888", fontSize: 12, fontFamily: "monospace", lineHeight: 18 },
  card: {
    backgroundColor: "#111",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    gap: 8,
  },
  label: { color: "#666", fontSize: 11, fontFamily: "monospace", letterSpacing: 1 },
  value: { color: "#CCC", fontSize: 13, fontFamily: "monospace" },
  button: {
    borderColor: "#333",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  buttonText: { color: "#CCC", fontSize: 13, fontFamily: "monospace" },
  empty: { color: "#555", fontSize: 13, fontFamily: "monospace", textAlign: "center", padding: 24 },
});
