import React, { useState } from "react";
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useCanary } from "../context/CanaryContext";
import { styles } from "../ui";

const ADB_COMMAND = "adb shell pm grant com.atomictech.canary android.permission.READ_LOGS";

export default function SettingsScreen() {
  const {
    memory,
    tier2Active,
    overlayAvailable,
    enableTier2,
    refreshOverlay,
    toggleTravel,
    addWatch,
  } = useCanary();
  const [cellDraft, setCellDraft] = useState("");
  const [siteDraft, setSiteDraft] = useState("");
  const [tier2Error, setTier2Error] = useState(false);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.card}>
        <Text style={styles.label}>TRAVEL MODE</Text>
        <Text style={styles.sub}>
          When a scan matches no learned place, travel mode can start a new place. Matching uses cells, not GPS.
        </Text>
        <Switch
          value={memory.places.travelMode}
          onValueChange={(value) => void toggleTravel(value)}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>SHANNON BASEBAND</Text>
        <Text style={styles.sub}>
          Optional read-only notes. One-time ADB grant, then activate. Raw log lines are not stored.
        </Text>
        <Text style={styles.value} selectable>
          {ADB_COMMAND}
        </Text>
        {tier2Active ? (
          <Text style={styles.sub}>Shannon notes are active.</Text>
        ) : (
          <TouchableOpacity
            style={styles.button}
            onPress={() => {
              void enableTier2().then((ok) => setTier2Error(!ok));
            }}
          >
            <Text style={styles.buttonText}>Activate Shannon notes</Text>
          </TouchableOpacity>
        )}
        {tier2Error && (
          <Text style={styles.sub}>READ_LOGS is not granted yet. Run the ADB command, then try again.</Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>CALL OVERLAY</Text>
        <Text style={styles.sub}>
          Optional status on the incoming-call screen. Overlay permission is granted in Android settings.
        </Text>
        <Text style={styles.sub}>{overlayAvailable ? "Overlay permission is on." : "Overlay permission is off."}</Text>
        <TouchableOpacity style={styles.button} onPress={() => void refreshOverlay()}>
          <Text style={styles.buttonText}>Check overlay permission</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>WATCHLIST</Text>
        <Text style={styles.sub}>A match is a reason to look. It is not a confirmation.</Text>
        <TextInput
          style={[styles.button, { color: "#CCC" }]}
          value={cellDraft}
          onChangeText={setCellDraft}
          keyboardType="number-pad"
          placeholder="Cell id"
          placeholderTextColor="#444"
        />
        <TouchableOpacity
          style={styles.button}
          onPress={() => {
            void addWatch("cells", Number(cellDraft));
            setCellDraft("");
          }}
        >
          <Text style={styles.buttonText}>Add cell</Text>
        </TouchableOpacity>
        <TextInput
          style={[styles.button, { color: "#CCC" }]}
          value={siteDraft}
          onChangeText={setSiteDraft}
          keyboardType="number-pad"
          placeholder="Site id"
          placeholderTextColor="#444"
        />
        <TouchableOpacity
          style={styles.button}
          onPress={() => {
            void addWatch("sites", Number(siteDraft));
            setSiteDraft("");
          }}
        >
          <Text style={styles.buttonText}>Add site</Text>
        </TouchableOpacity>
        {memory.watchlist.cells.map((entry) => (
          <Text key={`c-${entry.id}`} style={styles.sub}>
            Cell {entry.id}
          </Text>
        ))}
        {memory.watchlist.sites.map((entry) => (
          <Text key={`s-${entry.id}`} style={styles.sub}>
            Site {entry.id}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
}
