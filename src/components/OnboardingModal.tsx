import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { Modal, Text, TouchableOpacity, View } from "react-native";
import { styles } from "../ui";

const ONBOARDING_KEY = "@canary/onboarding_complete";

export const markOnboardingComplete = async (): Promise<void> => {
  await AsyncStorage.setItem(ONBOARDING_KEY, "1").catch(() => {});
};

export const isOnboardingComplete = async (): Promise<boolean> => {
  try {
    return (await AsyncStorage.getItem(ONBOARDING_KEY)) === "1";
  } catch {
    return false;
  }
};

export default function OnboardingModal({
  visible,
  onDone,
}: {
  visible: boolean;
  onDone: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={{ flex: 1, backgroundColor: "#000000AA", justifyContent: "center", padding: 20 }}>
        <View style={[styles.card, { gap: 12 }]}>
          <Text style={styles.title}>Canary</Text>
          <Text style={styles.sub}>
            Canary reads the cells this phone can see, learns the home lab, and keeps a reviewable record when a scan does not fit.
          </Text>
          <Text style={styles.sub}>
            Android needs location permission to read the cell list. Canary does not store GPS, IMSI, IMEI, or phone numbers.
          </Text>
          <Text style={styles.sub}>
            Shannon notes and the call overlay are optional. The app still works without them.
          </Text>
          <TouchableOpacity
            style={styles.button}
            onPress={() => {
              void markOnboardingComplete().then(onDone);
            }}
          >
            <Text style={styles.buttonText}>Start monitoring</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
