import { requireOptionalNativeModule } from "expo";
import { PermissionsAndroid, Platform } from "react-native";

import type {
  NativeCellInfo,
  CellInfoUpdateEvent,
  NativeShannonEvent,
  CallStateEvent,
} from "./src/CellMonitor.types";

export type {
  NativeCellInfo,
  CellInfoUpdateEvent,
  NativeShannonEvent,
  CallStateEvent,
} from "./src/CellMonitor.types";

type CellMonitorNative = {
  startMonitoring(): Promise<boolean>;
  stopMonitoring(): Promise<void>;
  triggerImmediateScan(): Promise<void>;
  startShannonStream(): Promise<void>;
  stopShannonStream(): Promise<void>;
  startCallMonitoring(): Promise<void>;
  stopCallMonitoring(): Promise<void>;
  getCurrentCallState(): Promise<number>;
  showClearOverlay(): Promise<void>;
  showStatusOverlay(label: string, summary: string): Promise<void>;
  dismissOverlay(): Promise<void>;
  isOverlayPermissionGranted(): Promise<boolean>;
  isReadLogsGranted(): Promise<boolean>;
  requestTier1Permissions(): Promise<boolean>;
  addListener(eventName: string, listener: (event: never) => void): { remove: () => void };
};

// Expo SDK 56 registers this as an Expo module, not on NativeModules.
const CellMonitor = requireOptionalNativeModule<CellMonitorNative>("CellMonitor");

const missing = async () => {
  throw new Error("CellMonitor native module is not available.");
};

export const startMonitoring = (): Promise<boolean> =>
  CellMonitor ? CellMonitor.startMonitoring() : missing();
export const stopMonitoring = (): Promise<void> =>
  CellMonitor ? CellMonitor.stopMonitoring() : Promise.resolve();
export const triggerImmediateScan = (): Promise<void> =>
  CellMonitor ? CellMonitor.triggerImmediateScan() : missing();

export const startShannonStream = (): Promise<void> =>
  CellMonitor ? CellMonitor.startShannonStream() : Promise.resolve();
export const stopShannonStream = (): Promise<void> =>
  CellMonitor ? CellMonitor.stopShannonStream() : Promise.resolve();

export const startCallMonitoring = (): Promise<void> =>
  CellMonitor ? CellMonitor.startCallMonitoring() : Promise.resolve();
export const stopCallMonitoring = (): Promise<void> =>
  CellMonitor ? CellMonitor.stopCallMonitoring() : Promise.resolve();
export const getCurrentCallState = (): Promise<number> =>
  CellMonitor ? CellMonitor.getCurrentCallState() : Promise.resolve(0);

export const CALL_STATE_IDLE = 0;
export const CALL_STATE_RINGING = 1;
export const CALL_STATE_OFFHOOK = 2;

export const showClearOverlay = (): Promise<void> =>
  CellMonitor ? CellMonitor.showClearOverlay() : Promise.resolve();
export const showStatusOverlay = (label: string, summary: string): Promise<void> =>
  CellMonitor ? CellMonitor.showStatusOverlay(label, summary) : Promise.resolve();
export const dismissOverlay = (): Promise<void> =>
  CellMonitor ? CellMonitor.dismissOverlay() : Promise.resolve();
export const isOverlayPermissionGranted = (): Promise<boolean> =>
  CellMonitor ? CellMonitor.isOverlayPermissionGranted() : Promise.resolve(false);

export const isReadLogsGranted = (): Promise<boolean> =>
  CellMonitor ? CellMonitor.isReadLogsGranted() : Promise.resolve(false);

const tier1Permissions = () => [
  PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
  PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
];

export const checkTier1Permissions = async (): Promise<boolean> => {
  if (Platform.OS !== "android") return false;
  const locationGranted =
    (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)) ||
    (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION));
  const phoneGranted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
  return locationGranted && phoneGranted;
};

export const requestTier1Permissions = async (): Promise<boolean> => {
  if (Platform.OS !== "android") return false;
  if (await checkTier1Permissions()) {
    if (typeof Platform.Version === "number" && Platform.Version >= 33) {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    return true;
  }

  const wanted = [...tier1Permissions()];
  if (typeof Platform.Version === "number" && Platform.Version >= 33) {
    wanted.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  await PermissionsAndroid.requestMultiple(wanted);
  return checkTier1Permissions();
};

export const addCellInfoListener = (listener: (event: CellInfoUpdateEvent) => void) =>
  CellMonitor?.addListener("onCellInfoUpdate", listener as (event: never) => void) ?? { remove: () => {} };

export const addShannonEventListener = (listener: (event: NativeShannonEvent) => void) =>
  CellMonitor?.addListener("onShannonEvent", listener as (event: never) => void) ?? { remove: () => {} };

export const addCallStateListener = (listener: (event: CallStateEvent) => void) =>
  CellMonitor?.addListener("onCallStateChange", listener as (event: never) => void) ?? { remove: () => {} };
