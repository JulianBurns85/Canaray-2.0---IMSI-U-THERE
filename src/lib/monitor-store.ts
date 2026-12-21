import { emptyBaseline } from "./engine/baseline";
import type { Baseline, StoredFinding, Watchlist } from "./engine/types";

const KEY = "canary-monitor-v1";

export type MonitorMemory = {
  baseline: Baseline;
  findings: StoredFinding[];
  watchlist: Watchlist;
};

export function emptyMemory(): MonitorMemory {
  return {
    baseline: emptyBaseline(),
    findings: [],
    watchlist: { cellIds: [], siteIds: [] },
  };
}

function isBaseline(value: unknown): value is Baseline {
  if (typeof value !== "object" || value === null) return false;
  const baseline = value as Baseline;
  return (
    typeof baseline.snapshotCount === "number" &&
    typeof baseline.ready === "boolean" &&
    typeof baseline.cells === "object" &&
    baseline.cells !== null &&
    Array.isArray(baseline.operators) &&
    Array.isArray(baseline.servingRsrps) &&
    Array.isArray(baseline.neighborCounts)
  );
}

export function loadMemory(): MonitorMemory {
  if (typeof window === "undefined") return emptyMemory();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return emptyMemory();
    const parsed = JSON.parse(raw) as Partial<MonitorMemory>;
    const fallback = emptyMemory();
    return {
      baseline: isBaseline(parsed.baseline) ? parsed.baseline : fallback.baseline,
      findings: Array.isArray(parsed.findings) ? parsed.findings.slice(0, 100) : [],
      watchlist: {
        cellIds: Array.isArray(parsed.watchlist?.cellIds)
          ? parsed.watchlist.cellIds.filter((id) => Number.isInteger(id))
          : [],
        siteIds: Array.isArray(parsed.watchlist?.siteIds)
          ? parsed.watchlist.siteIds.filter((id) => Number.isInteger(id))
          : [],
      },
    };
  } catch {
    return emptyMemory();
  }
}

export function saveMemory(memory: MonitorMemory): void {
  window.localStorage.setItem(
    KEY,
    JSON.stringify({
      baseline: memory.baseline,
      findings: memory.findings.slice(0, 100),
      watchlist: memory.watchlist,
    }),
  );
}
