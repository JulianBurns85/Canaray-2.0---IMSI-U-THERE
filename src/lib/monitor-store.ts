import type {
  Baseline,
  FindingReview,
  Place,
  PlaceBook,
  Snapshot,
  StoredFinding,
  TimelineScan,
  WatchEntry,
  Watchlist,
  WatchlistState,
  WatchSource,
} from "./engine/types";
import { emptyPlaceBook } from "./places";

export const KEY = "canary-monitor-v1";
export const TIMELINE_LIMIT = 200;
const FINDING_LIMIT = 100;

export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type MonitorMemory = {
  places: PlaceBook;
  timeline: TimelineScan[];
  findings: StoredFinding[];
  watchlist: WatchlistState;
};

const REVIEWS: FindingReview[] = ["unexplained", "travel", "new-local-tower", "expected"];

export function emptyMemory(): MonitorMemory {
  return {
    places: emptyPlaceBook(),
    timeline: [],
    findings: [],
    watchlist: { cells: [], sites: [] },
  };
}

export function asWatchlist(state: WatchlistState): Watchlist {
  return {
    cellIds: state.cells.map((entry) => entry.id),
    siteIds: state.sites.map((entry) => entry.id),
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

function isPlace(value: unknown): value is Place {
  if (typeof value !== "object" || value === null) return false;
  const place = value as Place;
  return typeof place.id === "string" && typeof place.name === "string" && isBaseline(place.baseline);
}

function isSnapshot(value: unknown): value is Snapshot {
  if (typeof value !== "object" || value === null) return false;
  const snapshot = value as Snapshot;
  return (
    typeof snapshot.id === "string" &&
    typeof snapshot.capturedAt === "string" &&
    (snapshot.source === "sample" || snapshot.source === "import" || snapshot.source === "phone") &&
    Array.isArray(snapshot.cells) &&
    Array.isArray(snapshot.baseband)
  );
}

function isTimelineScan(value: unknown): value is TimelineScan {
  if (typeof value !== "object" || value === null) return false;
  const scan = value as TimelineScan;
  return (
    isSnapshot(scan.snapshot) &&
    typeof scan.placeId === "string" &&
    typeof scan.placeName === "string" &&
    typeof scan.level === "string" &&
    Array.isArray(scan.findingCodes) &&
    Array.isArray(scan.findingKeys)
  );
}

function watchEntries(value: unknown, source: WatchSource): WatchEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: WatchEntry[] = [];
  for (const item of value) {
    if (Number.isInteger(item)) {
      entries.push({ id: item as number, source });
      continue;
    }
    if (typeof item !== "object" || item === null) continue;
    const entry = item as WatchEntry;
    if (!Number.isInteger(entry.id)) continue;
    entries.push({
      id: entry.id,
      source: entry.source === "registry" ? "registry" : "manual",
    });
  }
  return entries;
}

function readWatchlist(value: unknown): WatchlistState {
  if (typeof value !== "object" || value === null) return { cells: [], sites: [] };
  const list = value as {
    cells?: unknown;
    sites?: unknown;
    cellIds?: unknown;
    siteIds?: unknown;
  };
  return {
    cells: watchEntries(list.cells ?? list.cellIds, "manual"),
    sites: watchEntries(list.sites ?? list.siteIds, "manual"),
  };
}

function readPlaces(parsed: Record<string, unknown>): PlaceBook {
  const fallback = emptyPlaceBook();
  const book = parsed.places;
  if (typeof book === "object" && book !== null && Array.isArray((book as PlaceBook).places)) {
    const places = (book as PlaceBook).places.filter(isPlace);
    if (places.length > 0) {
      const named = places.map((place) => {
        const renamed =
          place.id === "home" && place.name === "Home" ? { ...place, name: "Home lab" } : place;
        return renamed.id === "home" ? { ...renamed, labLoaded: renamed.labLoaded === true } : renamed;
      });
      const activePlaceId =
        typeof (book as PlaceBook).activePlaceId === "string" &&
        named.some((place) => place.id === (book as PlaceBook).activePlaceId)
          ? (book as PlaceBook).activePlaceId
          : named[0].id;
      return {
        places: named,
        activePlaceId,
        travelMode: (book as PlaceBook).travelMode === true,
      };
    }
  }
  if (isBaseline(parsed.baseline)) {
    return {
      places: [{ id: "home", name: "Home lab", baseline: parsed.baseline, labLoaded: false }],
      activePlaceId: "home",
      travelMode: false,
    };
  }
  return fallback;
}

function readFindings(value: unknown): StoredFinding[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, FINDING_LIMIT).flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const finding = item as StoredFinding;
    if (typeof finding.id !== "string" || typeof finding.code !== "string") return [];
    const review = REVIEWS.includes(finding.review) ? finding.review : "unexplained";
    return [{ ...finding, review }];
  });
}

export function parseMemory(raw: string | null): MonitorMemory {
  if (!raw) return emptyMemory();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      places: readPlaces(parsed),
      timeline: Array.isArray(parsed.timeline)
        ? parsed.timeline.filter(isTimelineScan).slice(-TIMELINE_LIMIT)
        : [],
      findings: readFindings(parsed.findings),
      watchlist: readWatchlist(parsed.watchlist),
    };
  } catch {
    return emptyMemory();
  }
}

export function serializeMemory(memory: MonitorMemory): string {
  return JSON.stringify({
    places: memory.places,
    timeline: memory.timeline.slice(-TIMELINE_LIMIT),
    findings: memory.findings.slice(0, FINDING_LIMIT),
    watchlist: memory.watchlist,
  });
}

export async function loadMemory(store: KeyValueStore): Promise<MonitorMemory> {
  try {
    return parseMemory(await store.getItem(KEY));
  } catch {
    return emptyMemory();
  }
}

export async function saveMemory(store: KeyValueStore, memory: MonitorMemory): Promise<void> {
  await store.setItem(KEY, serializeMemory(memory));
}
