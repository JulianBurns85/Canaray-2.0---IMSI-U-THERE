import { BASELINE_READY_AFTER, learn } from "./engine/baseline";
import { assess, shouldLearn } from "./engine/detect";
import { BASELINE_NOT_LOADED, homeLabBaselineLoaded, scoreHomeScan } from "./engine/score";
import type {
  Assessment,
  FindingReview,
  Snapshot,
  StoredFinding,
  TimelineScan,
} from "./engine/types";
import { asWatchlist, TIMELINE_LIMIT, type MonitorMemory } from "./monitor-store";
import {
  activePlace,
  replaceActiveBaseline,
  resolvePlace,
  setHomeLabLoaded,
} from "./places";

export const LEVEL_COPY: Record<Assessment["level"], { label: string; summary: string }> = {
  clear: {
    label: "Clear",
    summary: "The current scan matches the place Canary has learned.",
  },
  hold: {
    label: "Hold",
    summary: "This poll is held. One reading is not yet a finding.",
  },
  new: {
    label: "New",
    summary: "The serving cell is one this place has not served. That is not a clear match.",
  },
  drift: {
    label: "Drift",
    summary: "A known cell stayed far stronger than its own learned range.",
  },
  spoof: {
    label: "Spoof",
    summary: "A known cell changed operator or tracking area and stayed that way.",
  },
  watch: {
    label: "Watch",
    summary: "Something changed. It may be ordinary. Keep the scan and see if it repeats.",
  },
  elevated: {
    label: "Elevated",
    summary: "Several signs do not fit the learned place. Review the evidence before treating this as settled.",
  },
  alert: {
    label: "Alert",
    summary: "A watchlist match, a cipher problem, or a downgrade onto an unfamiliar cell. This is an indicator, not proof.",
  },
};

export type ObserveResult = {
  memory: MonitorMemory;
  snapshot: Snapshot;
  assessment: Assessment | null;
  scored: boolean;
  learning: boolean;
  reason: string | null;
};

function uniqueSnapshotId(snapshot: Snapshot, timeline: TimelineScan[]): string {
  if (!timeline.some((scan) => scan.snapshot.id === snapshot.id)) return snapshot.id;
  return `${snapshot.id}-${timeline.length + 1}`;
}

function previousSnapshot(timeline: TimelineScan[]): Snapshot | null {
  return timeline.at(-1)?.snapshot ?? null;
}

function sameFindingSet(existing: StoredFinding[], findings: Assessment["findings"]): boolean {
  const latest = existing.slice(0, findings.length);
  if (latest.length !== findings.length) return false;
  return findings.every((finding, index) => latest[index]?.code === finding.code && latest[index]?.cellKey === finding.cellKey);
}

function stampFindings(
  memory: MonitorMemory,
  snapshot: Snapshot,
  assessment: Assessment,
  placeName: string,
): StoredFinding[] {
  if (assessment.findings.length === 0 || sameFindingSet(memory.findings, assessment.findings)) {
    return memory.findings;
  }
  const stamped = assessment.findings.map((item) => ({
    ...item,
    capturedAt: snapshot.capturedAt,
    snapshotId: snapshot.id,
    source: snapshot.source,
    review: "unexplained" as const,
    placeName,
  }));
  return [...stamped, ...memory.findings].slice(0, 100);
}

function appendTimeline(
  memory: MonitorMemory,
  snapshot: Snapshot,
  placeId: string,
  placeName: string,
  assessment: Assessment | null,
): TimelineScan[] {
  const scan: TimelineScan = {
    snapshot,
    placeId,
    placeName,
    level: assessment?.level ?? "hold",
    findingCodes: assessment?.findings.map((item) => item.code) ?? [],
    findingKeys: assessment?.findings.flatMap((item) => (item.cellKey ? [item.cellKey] : [])) ?? [],
  };
  return [...memory.timeline, scan].slice(-TIMELINE_LIMIT);
}

export function observeScan(memory: MonitorMemory, rawSnapshot: Snapshot): ObserveResult {
  const snapshot: Snapshot = {
    ...rawSnapshot,
    id: uniqueSnapshotId(rawSnapshot, memory.timeline),
    source: "phone",
  };

  let places = resolvePlace(memory.places, snapshot);
  let place = activePlace(places);
  const previous = previousSnapshot(memory.timeline);
  const watchlist = asWatchlist(memory.watchlist);

  if (place.id === "home" && !homeLabBaselineLoaded(place)) {
    const learning = assess(snapshot, place.baseline, previous, watchlist);
    let baseline = place.baseline;
    if (snapshot.cells.length > 0 && shouldLearn(learning, baseline)) {
      baseline = learn(baseline, snapshot);
    }
    places = replaceActiveBaseline({ ...places, activePlaceId: "home" }, baseline);
    places = setHomeLabLoaded(places, baseline.ready);
    place = activePlace(places);
    const nextMemory: MonitorMemory = {
      ...memory,
      places,
      timeline: appendTimeline(memory, snapshot, place.id, place.name, null),
    };
    return {
      memory: nextMemory,
      snapshot,
      assessment: null,
      scored: false,
      learning: !baseline.ready,
      reason: baseline.ready
        ? "The home-lab baseline is loaded. The next scan will be scored."
        : `Learning the home lab. ${Math.max(0, BASELINE_READY_AFTER - baseline.snapshotCount)} scans left.`,
    };
  }

  if (place.id === "home") {
    const scored = scoreHomeScan(snapshot, place, previous, watchlist);
    if (!scored.scored || !scored.assessment) {
      return {
        memory: {
          ...memory,
          places,
          timeline: appendTimeline(memory, snapshot, place.id, place.name, null),
        },
        snapshot,
        assessment: null,
        scored: false,
        learning: false,
        reason: scored.reason ?? BASELINE_NOT_LOADED,
      };
    }
    places = replaceActiveBaseline(places, scored.baseline);
    places = {
      ...places,
      places: places.places.map((item) => (item.id === "home" ? { ...item, hold: scored.hold } : item)),
    };
    place = activePlace(places);
    return {
      memory: {
        ...memory,
        places,
        timeline: appendTimeline(memory, snapshot, place.id, place.name, scored.assessment),
        findings: stampFindings(memory, snapshot, scored.assessment, place.name),
      },
      snapshot,
      assessment: scored.assessment,
      scored: true,
      learning: false,
      reason: scored.assessment.reason ?? null,
    };
  }

  const assessment = assess(snapshot, place.baseline, previous, watchlist);
  let baseline = place.baseline;
  if (snapshot.cells.length > 0 && shouldLearn(assessment, baseline)) {
    baseline = learn(baseline, snapshot);
    places = replaceActiveBaseline(places, baseline);
    place = activePlace(places);
  }

  return {
    memory: {
      ...memory,
      places,
      timeline: appendTimeline(memory, snapshot, place.id, place.name, assessment),
      findings: stampFindings(memory, snapshot, assessment, place.name),
    },
    snapshot,
    assessment,
    scored: true,
    learning: !place.baseline.ready,
    reason: assessment.reason ?? null,
  };
}

export function reviewFinding(
  memory: MonitorMemory,
  findingId: string,
  review: FindingReview,
): MonitorMemory {
  return {
    ...memory,
    findings: memory.findings.map((finding) =>
      finding.id === findingId ? { ...finding, review } : finding,
    ),
  };
}

export function setTravelMode(memory: MonitorMemory, travelMode: boolean): MonitorMemory {
  return { ...memory, places: { ...memory.places, travelMode } };
}

export function addWatchId(
  memory: MonitorMemory,
  kind: "cells" | "sites",
  id: number,
): MonitorMemory {
  if (!Number.isInteger(id) || id < 0) return memory;
  if (memory.watchlist[kind].some((entry) => entry.id === id)) return memory;
  return {
    ...memory,
    watchlist: {
      ...memory.watchlist,
      [kind]: [...memory.watchlist[kind], { id, source: "manual" }],
    },
  };
}

export function resetMemory(): MonitorMemory {
  return {
    places: memoryHomeReset(),
    timeline: [],
    findings: [],
    watchlist: { cells: [], sites: [] },
  };
}

function memoryHomeReset() {
  return {
    places: [
      {
        id: "home",
        name: "Home lab",
        baseline: {
          snapshotCount: 0,
          ready: false,
          cells: {},
          operators: [],
          servingRsrps: [],
          neighborCounts: [],
        },
        labLoaded: false,
      },
    ],
    activePlaceId: "home",
    travelMode: false,
  };
}
