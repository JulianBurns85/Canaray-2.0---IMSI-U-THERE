import React from "react";
import { ScrollView, Text, View } from "react-native";
import { styles } from "../ui";

export default function AboutScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Canary</Text>
      <Text style={styles.sub}>
        Learns the cells that belong at the home lab and any later place, then explains scans that do not fit.
      </Text>
      <View style={styles.card}>
        <Text style={styles.label}>WHAT IT READS</Text>
        <Text style={styles.sub}>NR, LTE, WCDMA, and GSM cells from this phone. Optional Shannon notes on Pixel hardware.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>WHAT IT KEEPS</Text>
        <Text style={styles.sub}>
          Place baselines, a scan timeline, findings, and a local watchlist. No IMSI, IMEI, phone numbers, or GPS.
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>LIMITS</Text>
        <Text style={styles.sub}>
          Canary does not transmit, jam, or change a radio. A finding is a reason to look closer, not proof of a device or a party.
        </Text>
      </View>
    </ScrollView>
  );
}
