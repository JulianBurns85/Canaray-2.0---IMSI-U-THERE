import React, { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { CanaryProvider } from "./src/context/CanaryContext";
import HomeScreen from "./src/screens/HomeScreen";
import ScanScreen from "./src/screens/ScanScreen";
import HistoryScreen from "./src/screens/HistoryScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import AboutScreen from "./src/screens/AboutScreen";

const TABS = [
  { name: "Home", Screen: HomeScreen },
  { name: "Cells", Screen: ScanScreen },
  { name: "History", Screen: HistoryScreen },
  { name: "Settings", Screen: SettingsScreen },
  { name: "About", Screen: AboutScreen },
] as const;

type TabIndex = 0 | 1 | 2 | 3 | 4;

function CanaryShell() {
  const [activeTab, setActiveTab] = useState<TabIndex>(0);
  const { Screen } = TABS[activeTab];
  const insets = useSafeAreaInsets();

  return (
    <View style={[appStyles.root, { paddingTop: insets.top }]}>
      <ExpoStatusBar style="light" />
      <View style={appStyles.header}>
        <Text style={appStyles.headerTitle}>CANARY</Text>
        <Text style={appStyles.headerSub}>{TABS[activeTab].name.toUpperCase()}</Text>
      </View>
      <View style={appStyles.content}>
        <Screen />
      </View>
      <View style={[appStyles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {TABS.map((tab, index) => {
          const active = index === activeTab;
          return (
            <TouchableOpacity
              key={tab.name}
              style={appStyles.tab}
              onPress={() => setActiveTab(index as TabIndex)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[appStyles.tabLabel, active && appStyles.tabLabelActive]}>{tab.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <CanaryProvider>
        <CanaryShell />
      </CanaryProvider>
    </SafeAreaProvider>
  );
}

const appStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0A0A0A" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1A1A1A",
    backgroundColor: "#0D0D0D",
  },
  headerTitle: {
    color: "#00D68F",
    fontSize: 16,
    fontFamily: "monospace",
    fontWeight: "700",
    letterSpacing: 4,
  },
  headerSub: { color: "#444", fontSize: 11, fontFamily: "monospace", letterSpacing: 2 },
  content: { flex: 1, backgroundColor: "#0A0A0A" },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#0D0D0D",
    borderTopWidth: 1,
    borderTopColor: "#1A1A1A",
    paddingTop: 10,
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8 },
  tabLabel: { fontSize: 11, fontFamily: "monospace", color: "#444" },
  tabLabelActive: { color: "#00D68F" },
});
