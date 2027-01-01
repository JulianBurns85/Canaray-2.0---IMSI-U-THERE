import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";

import {
  addCallStateListener,
  addCellInfoListener,
  addShannonEventListener,
  CALL_STATE_IDLE,
  CALL_STATE_RINGING,
  dismissOverlay,
  isOverlayPermissionGranted,
  isReadLogsGranted,
  checkTier1Permissions,
  requestTier1Permissions,
  showClearOverlay,
  showStatusOverlay,
  startCallMonitoring,
  startMonitoring,
  startShannonStream,
  stopCallMonitoring,
  stopMonitoring,
  stopShannonStream,
  triggerImmediateScan,
} from "cell-monitor";

import type { Assessment, FindingReview, Snapshot } from "../lib/engine/types";
import type { CellInfoUpdateEvent } from "../../modules/cell-monitor/src/CellMonitor.types";
import { chartFromTimeline } from "../lib/evidence";
import {
  emptyMemory,
  loadMemory,
  saveMemory,
  type KeyValueStore,
  type MonitorMemory,
} from "../lib/monitor-store";
import {
  addWatchId,
  LEVEL_COPY,
  observeScan,
  resetMemory,
  reviewFinding,
  setTravelMode,
} from "../lib/observe";
import { snapshotFromCellEvent, ScanError } from "../lib/phone-scan";
import { attachBaseband, basebandFromShannon } from "../lib/shannon";
import { activePlace } from "../lib/places";
import { homeLabBaselineLoaded } from "../lib/engine/score";
import type { BasebandEvent } from "../lib/engine/types";

const store: KeyValueStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
};

export type CanaryContextValue = {
  ready: boolean;
  memory: MonitorMemory;
  snapshot: Snapshot | null;
  assessment: Assessment | null;
  learning: boolean;
  statusLabel: string;
  statusSummary: string;
  scanError: string | null;
  permissionGranted: boolean;
  tier2Active: boolean;
  overlayAvailable: boolean;
  lastScanTime: Date | null;
  requestPermissions: () => Promise<boolean>;
  scanNow: () => Promise<void>;
  enableTier2: () => Promise<boolean>;
  refreshOverlay: () => Promise<boolean>;
  markFinding: (id: string, review: FindingReview) => Promise<void>;
  toggleTravel: (enabled: boolean) => Promise<void>;
  addWatch: (kind: "cells" | "sites", id: number) => Promise<void>;
  resetLearning: () => Promise<void>;
};

const CanaryContext = createContext<CanaryContextValue | null>(null);

export function useCanary(): CanaryContextValue {
  const ctx = useContext(CanaryContext);
  if (!ctx) throw new Error("useCanary must be inside CanaryProvider");
  return ctx;
}

export function CanaryProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [memory, setMemory] = useState<MonitorMemory>(emptyMemory());
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [learning, setLearning] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [tier2Active, setTier2Active] = useState(false);
  const [overlayAvailable, setOverlayAvailable] = useState(false);
  const [lastScanTime, setLastScanTime] = useState<Date | null>(null);

  const memoryRef = useRef(memory);
  const basebandRef = useRef<BasebandEvent[]>([]);
  const callStateRef = useRef(CALL_STATE_IDLE);

  const persist = useCallback(async (next: MonitorMemory) => {
    memoryRef.current = next;
    setMemory(next);
    await saveMemory(store, next);
  }, []);

  const applyScan = useCallback(
    async (nextSnapshot: Snapshot) => {
      const withNotes: Snapshot = {
        ...nextSnapshot,
        baseband: basebandRef.current,
      };
      basebandRef.current = [];
      const result = observeScan(memoryRef.current, withNotes);
      await persist(result.memory);
      setSnapshot(result.snapshot);
      setAssessment(result.assessment);
      setLearning(result.learning || !homeLabBaselineLoaded(activePlace(result.memory.places)));
      setReason(result.reason);
      setScanError(null);
      setLastScanTime(new Date());

      if (callStateRef.current === CALL_STATE_RINGING && overlayAvailable) {
        const level = result.assessment?.level ?? "hold";
        const copy = LEVEL_COPY[level];
        if (level === "clear") await showClearOverlay();
        else await showStatusOverlay(result.learning ? "Learning" : copy.label, result.reason ?? copy.summary);
      }
    },
    [overlayAvailable, persist],
  );

  const applyCellEvent = useCallback(
    (event: CellInfoUpdateEvent) => {
      try {
        const next = snapshotFromCellEvent(event);
        void applyScan(next);
      } catch (error) {
        const message = error instanceof ScanError ? error.message : "The phone scan could not be read.";
        setScanError(message);
      }
    },
    [applyScan],
  );

  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      const loaded = await loadMemory(store);
      if (!mounted) return;
      memoryRef.current = loaded;
      setMemory(loaded);
      const last = loaded.timeline.at(-1);
      if (last) {
        setSnapshot(last.snapshot);
        setLastScanTime(new Date(last.snapshot.capturedAt));
      }
      const home = loaded.places.places.find((place) => place.id === "home");
      setLearning(!home || !homeLabBaselineLoaded(home));
      setReady(true);
    };
    void boot();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const cellSub = addCellInfoListener((event) => {
      applyCellEvent(event);
    });
    const shannonSub = addShannonEventListener((event) => {
      const note = basebandFromShannon(event);
      if (note) basebandRef.current = attachBaseband(basebandRef.current, note);
    });
    const callSub = addCallStateListener((event) => {
      callStateRef.current = event.call_state;
      if (event.call_state !== CALL_STATE_RINGING) void dismissOverlay();
    });

    void (async () => {
      const granted = await requestTier1Permissions();
      setPermissionGranted(granted);
      if (!granted) {
        setScanError("Allow location and phone permission so Canary can read the cell list. GPS is not stored.");
        return;
      }
      try {
        await startMonitoring();
        await startCallMonitoring();
        const logs = await isReadLogsGranted();
        if (logs) {
          await startShannonStream();
          setTier2Active(true);
        }
        setOverlayAvailable(await isOverlayPermissionGranted());
        applyCellEvent(await triggerImmediateScan());
      } catch (error) {
        setScanError(error instanceof Error ? error.message : "Monitoring could not start.");
      }
    })();

    const appState = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void (async () => {
        const granted = await checkTier1Permissions();
        setPermissionGranted(granted);
        if (!granted) return;
        setScanError(null);
        try {
          await startMonitoring();
          await startCallMonitoring();
          applyCellEvent(await triggerImmediateScan());
        } catch (error) {
          setScanError(error instanceof Error ? error.message : "Monitoring could not start.");
        }
      })();
    });

    return () => {
      cellSub.remove();
      shannonSub.remove();
      callSub.remove();
      appState.remove();
      void stopMonitoring();
      void stopShannonStream();
      void stopCallMonitoring();
    };
  }, [ready, applyScan, applyCellEvent]);

  const requestPermissions = useCallback(async () => {
    const granted = await requestTier1Permissions();
    setPermissionGranted(granted);
    if (granted) {
      setScanError(null);
      await startMonitoring();
      applyCellEvent(await triggerImmediateScan());
    }
    return granted;
  }, []);

  const scanNow = useCallback(async () => {
    try {
      applyCellEvent(await triggerImmediateScan());
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "The scan could not start.");
    }
  }, [applyCellEvent]);

  const enableTier2 = useCallback(async () => {
    const granted = await isReadLogsGranted();
    if (!granted) return false;
    await startShannonStream();
    setTier2Active(true);
    return true;
  }, []);

  const refreshOverlay = useCallback(async () => {
    const granted = await isOverlayPermissionGranted();
    setOverlayAvailable(granted);
    return granted;
  }, []);

  const markFinding = useCallback(
    async (id: string, review: FindingReview) => {
      await persist(reviewFinding(memoryRef.current, id, review));
    },
    [persist],
  );

  const toggleTravel = useCallback(
    async (enabled: boolean) => {
      await persist(setTravelMode(memoryRef.current, enabled));
    },
    [persist],
  );

  const addWatch = useCallback(
    async (kind: "cells" | "sites", id: number) => {
      await persist(addWatchId(memoryRef.current, kind, id));
    },
    [persist],
  );

  const resetLearning = useCallback(async () => {
    const next = resetMemory();
    await persist(next);
    setSnapshot(null);
    setAssessment(null);
    setLearning(true);
    setReason("Learning the home lab from the next phone scans.");
  }, [persist]);

  const place = activePlace(memory.places);
  const statusLabel = learning
    ? "Learning"
    : assessment
      ? LEVEL_COPY[assessment.level].label
      : scanError
        ? "Scan failed"
        : "Waiting";
  const statusSummary = scanError
    ? scanError
    : reason
      ? reason
      : assessment
        ? LEVEL_COPY[assessment.level].summary
        : learning
          ? `Learning ${place.name} from the cells this phone can see.`
          : "Waiting for the first phone scan.";

  const value = useMemo<CanaryContextValue>(
    () => ({
      ready,
      memory,
      snapshot,
      assessment,
      learning,
      statusLabel,
      statusSummary,
      scanError,
      permissionGranted,
      tier2Active,
      overlayAvailable,
      lastScanTime,
      requestPermissions,
      scanNow,
      enableTier2,
      refreshOverlay,
      markFinding,
      toggleTravel,
      addWatch,
      resetLearning,
    }),
    [
      ready,
      memory,
      snapshot,
      assessment,
      learning,
      statusLabel,
      statusSummary,
      scanError,
      permissionGranted,
      tier2Active,
      overlayAvailable,
      lastScanTime,
      requestPermissions,
      scanNow,
      enableTier2,
      refreshOverlay,
      markFinding,
      toggleTravel,
      addWatch,
      resetLearning,
    ],
  );

  return <CanaryContext.Provider value={value}>{children}</CanaryContext.Provider>;
}

export { chartFromTimeline };
