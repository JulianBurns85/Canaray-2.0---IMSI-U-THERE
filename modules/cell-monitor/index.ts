import { NativeModules, NativeEventEmitter } from "react-native";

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

const CellMonitor = NativeModules.CellMonitor;
const emitter = CellMonitor ? new NativeEventEmitter(CellMonitor) : null;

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
export const requestTier1Permissions = (): Promise<boolean> =>
  CellMonitor ? CellMonitor.requestTier1Permissions() : Promise.resolve(false);

export const addCellInfoListener = (listener: (event: CellInfoUpdateEvent) => void) =>
  emitter?.addListener("onCellInfoUpdate", listener) ?? { remove: () => {} };

export const addShannonEventListener = (listener: (event: NativeShannonEvent) => void) =>
  emitter?.addListener("onShannonEvent", listener) ?? { remove: () => {} };

export const addCallStateListener = (listener: (event: CallStateEvent) => void) =>
  emitter?.addListener("onCallStateChange", listener) ?? { remove: () => {} };
