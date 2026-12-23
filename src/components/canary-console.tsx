"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  BASELINE_READY_AFTER,
  isKnownCell,
  learn,
  lteSiteId,
} from "@/lib/engine/baseline";
import { assess, shouldLearn } from "@/lib/engine/detect";
import { ImportError, parseObservationImport } from "@/lib/engine/parse";
import { BASELINE_NOT_LOADED, homeLabBaselineLoaded, scoreHomeScan } from "@/lib/engine/score";
import type {
  Assessment,
  FindingReview,
  Level,
  PlaceBook,
  Snapshot,
  StoredFinding,
  TimelineScan,
  WatchlistState,
  WatchSource,
} from "@/lib/engine/types";
import {
  caseFile,
  chartFromTimeline,
  timeEvidence,
  type Handover,
  type SignalSample,
} from "@/lib/evidence";
import {
  asWatchlist,
  emptyMemory,
  loadMemory,
  saveMemory,
  TIMELINE_LIMIT,
  type MonitorMemory,
} from "@/lib/monitor-store";
import {
  activePlace,
  emptyPlaceBook,
  replaceActiveBaseline,
  resolvePlace,
  setHomeLabLoaded,
} from "@/lib/places";
import { bandLabel, cellLabel, signalPercent, signalQuality } from "@/lib/radio";
import { loadRegistry, RELATED_PROJECTS, type RegistryCell } from "@/lib/related";
import {
  SAMPLE_IMPORT,
  SCENARIOS,
  scenarioSnapshot,
  type ScenarioId,
} from "@/lib/scenarios";

const LEVEL_COPY: Record<Level, { label: string; summary: string }> = {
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

const REVIEW_COPY: Record<FindingReview, string> = {
  unexplained: "Unexplained",
  travel: "Travel",
  "new-local-tower": "New local tower",
  expected: "Expected",
};

function levelClass(level: Level): string {
  if (level === "alert") return "bg-red-500/15 text-red-300 ring-red-500/30";
  if (level === "elevated") return "bg-orange-500/15 text-orange-200 ring-orange-500/30";
  if (level === "hold" || level === "new" || level === "watch" || level === "drift" || level === "spoof") {
    return "bg-amber-400/15 text-amber-200 ring-amber-400/30";
  }
  return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function operatorLabel(cell: Snapshot["cells"][number]): string {
  if (cell.mcc === "505" && cell.mnc === "01") return "505-01 · Telstra";
  if (cell.mcc === "505" && cell.mnc === "02") return "505-02 · Optus";
  if (cell.mcc === "505" && cell.mnc === "03") return "505-03 · Vodafone";
  return `${cell.mcc}-${cell.mnc}`;
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function SignalHistory({ samples }: { samples: SignalSample[] }) {
  if (samples.length < 2) {
    return <p className="text-sm text-muted-foreground">Signal history appears after a few scans.</p>;
  }
  const width = 280;
  const height = 72;
  const values = samples.map((sample) => sample.rsrp);
  const min = Math.min(...values, -110);
  const max = Math.max(...values, -60);
  const span = Math.max(1, max - min);
  const points = samples
    .map((sample, index) => {
      const x = (index / (samples.length - 1)) * width;
      const y = height - ((sample.rsrp - min) / span) * (height - 8) - 4;
      return `${x},${y}`;
    })
    .join(" ");
  const handovers = samples
    .map((sample, index) => ({ sample, index }))
    .filter((item) => item.sample.handover);

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="80"
        preserveAspectRatio="none"
        className="block h-20 w-full text-amber-300"
        role="img"
        aria-label="Serving signal history with handover marks"
      >
        {handovers.map(({ index }) => {
          const x = (index / (samples.length - 1)) * width;
          return (
            <line
              key={`handover-${index}`}
              x1={x}
              x2={x}
              y1={0}
              y2={height}
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeDasharray="3 3"
            />
          );
        })}
        <polyline fill="none" stroke="currentColor" strokeWidth="2" points={points} />
      </svg>
      <p className="text-xs text-muted-foreground">
        Serving RSRP from {samples[0]?.rsrp} dBm to {samples[samples.length - 1]?.rsrp} dBm across the last {samples.length} scans.
        {handovers.length > 0
          ? ` Dashed marks show ${handovers.length} handover${handovers.length === 1 ? "" : "s"}.`
          : " No handover in this stretch."}
      </p>
    </div>
  );
}

function sourceLabel(source: Snapshot["source"]): string {
  if (source === "sample") return "Sample";
  if (source === "phone") return "Phone";
  return "Import";
}

function sameFindingSet(history: StoredFinding[], findings: Assessment["findings"]): boolean {
  const latest = history[0];
  if (!latest) return false;
  const latestCodes = history
    .filter((item) => item.snapshotId === latest.snapshotId)
    .map((item) => item.code)
    .sort()
    .join("|");
  const nextCodes = findings
    .map((item) => item.code)
    .sort()
    .join("|");
  return latestCodes === nextCodes;
}

function uniqueSnapshotId(snapshot: Snapshot, timeline: TimelineScan[]): string {
  if (!timeline.some((scan) => scan.snapshot.id === snapshot.id)) return snapshot.id;
  return `${snapshot.id}-${timeline.length + 1}`;
}

export function CanaryConsole() {
  const [ready, setReady] = useState(false);
  const [places, setPlaces] = useState<PlaceBook>(emptyMemory().places);
  const [timeline, setTimeline] = useState<TimelineScan[]>([]);
  const [findings, setFindings] = useState<StoredFinding[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistState>({ cells: [], sites: [] });
  const [scenario, setScenario] = useState<ScenarioId>("home");
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [mode, setMode] = useState<"sample" | "import" | "phone">("sample");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [importText, setImportText] = useState(SAMPLE_IMPORT);
  const [importError, setImportError] = useState<string | null>(null);
  const [collectNote, setCollectNote] = useState<string | null>(null);
  const [collectBusy, setCollectBusy] = useState(false);
  const [cellDraft, setCellDraft] = useState("");
  const [siteDraft, setSiteDraft] = useState("");
  const [watchError, setWatchError] = useState<string | null>(null);
  const [registryCells, setRegistryCells] = useState<RegistryCell[]>([]);
  const [registryNote, setRegistryNote] = useState<string | null>(null);
  const [registryBusy, setRegistryBusy] = useState(false);
  const [signalHistory, setSignalHistory] = useState<SignalSample[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [tab, setTab] = useState("status");
  const [focusScanId, setFocusScanId] = useState<string | null>(null);
  const [placeNameDraft, setPlaceNameDraft] = useState("Home lab");

  const placesRef = useRef(places);
  const timelineRef = useRef(timeline);
  const watchlistRef = useRef(watchlist);
  const findingsRef = useRef(findings);
  const previousRef = useRef<Snapshot | null>(null);
  const lastIngestedRef = useRef<string | null>(null);
  const sessionRef = useRef("session");

  const place = activePlace(places);
  const baseline = place.baseline;

  function persist(next: MonitorMemory) {
    saveMemory(next);
  }

  function currentMemory(overrides: Partial<MonitorMemory> = {}): MonitorMemory {
    return {
      places: overrides.places ?? placesRef.current,
      timeline: overrides.timeline ?? timelineRef.current,
      findings: overrides.findings ?? findingsRef.current,
      watchlist: overrides.watchlist ?? watchlistRef.current,
    };
  }

  function applyChart(nextTimeline: TimelineScan[]) {
    const chart = chartFromTimeline(nextTimeline);
    setSignalHistory(chart.samples);
    setHandovers(chart.handovers);
  }

  function ingest(rawSnapshot: Snapshot) {
    const nextSnapshot = {
      ...rawSnapshot,
      id: uniqueSnapshotId(rawSnapshot, timelineRef.current),
    };
    if (lastIngestedRef.current === nextSnapshot.id) return;
    lastIngestedRef.current = nextSnapshot.id;

    const nextPlaces = resolvePlace(placesRef.current, nextSnapshot);
    placesRef.current = nextPlaces;
    setPlaces(nextPlaces);
    setPlaceNameDraft(activePlace(nextPlaces).name);
    const currentPlace = activePlace(nextPlaces);
    const currentBaseline = currentPlace.baseline;
    const result = assess(
      nextSnapshot,
      currentBaseline,
      previousRef.current,
      asWatchlist(watchlistRef.current),
    );
    previousRef.current = nextSnapshot;
    setSnapshot(nextSnapshot);
    setAssessment(result);

    let nextBaseline = currentBaseline;
    if (nextSnapshot.cells.length > 0 && shouldLearn(result, currentBaseline)) {
      nextBaseline = learn(currentBaseline, nextSnapshot);
      const learnedPlaces = replaceActiveBaseline(nextPlaces, nextBaseline);
      placesRef.current = learnedPlaces;
      setPlaces(learnedPlaces);
    }

    const scan: TimelineScan = {
      snapshot: nextSnapshot,
      placeId: currentPlace.id,
      placeName: currentPlace.name,
      level: result.level,
      findingCodes: result.findings.map((item) => item.code),
      findingKeys: result.findings.flatMap((item) => (item.cellKey ? [item.cellKey] : [])),
    };
    const nextTimeline = [...timelineRef.current, scan].slice(-TIMELINE_LIMIT);
    timelineRef.current = nextTimeline;
    setTimeline(nextTimeline);
    applyChart(nextTimeline);

    let nextFindings = findingsRef.current;
    if (result.findings.length > 0 && !sameFindingSet(nextFindings, result.findings)) {
      const stamped = result.findings.map((item) => ({
        ...item,
        capturedAt: nextSnapshot.capturedAt,
        snapshotId: nextSnapshot.id,
        source: nextSnapshot.source,
        review: "unexplained" as const,
        placeName: currentPlace.name,
      }));
      nextFindings = [...stamped, ...nextFindings].slice(0, 100);
      findingsRef.current = nextFindings;
      setFindings(nextFindings);
    }

    persist(currentMemory({ findings: nextFindings, timeline: nextTimeline }));
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      sessionRef.current = `s${Date.now()}`;
      const memory = loadMemory();
      placesRef.current = memory.places;
      timelineRef.current = memory.timeline;
      findingsRef.current = memory.findings;
      watchlistRef.current = memory.watchlist;
      setPlaces(memory.places);
      setTimeline(memory.timeline);
      setFindings(memory.findings);
      setWatchlist(memory.watchlist);
      setPlaceNameDraft(activePlace(memory.places).name);
      const last = memory.timeline.at(-1);
      if (last) {
        setSnapshot(last.snapshot);
        previousRef.current = last.snapshot;
        const restored = assess(
          last.snapshot,
          activePlace(memory.places).baseline,
          memory.timeline.at(-2)?.snapshot ?? null,
          asWatchlist(memory.watchlist),
        );
        setAssessment(restored);
        if (last.snapshot.source === "phone" || last.snapshot.source === "import") {
          setMode(last.snapshot.source);
          setPlaying(false);
        }
      }
      applyChart(memory.timeline);
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!ready || !playing || mode !== "sample") return;
    const sample = scenarioSnapshot(scenario, tick);
    ingest({ ...sample, id: `${sample.id}-${sessionRef.current}` });
    const timer = window.setInterval(() => {
      setTick((current) => current + 1);
    }, 2500);
    return () => window.clearInterval(timer);
    // ingest reads refs; tick drives the next sample scan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, playing, mode, scenario, tick]);

  const serving = assessment?.serving ?? null;
  const level = assessment?.level ?? "clear";
  const learningLeft = Math.max(0, BASELINE_READY_AFTER - baseline.snapshotCount);

  const knownCount = useMemo(() => {
    return Object.values(baseline.cells).filter((cell) => cell.seen >= 3).length;
  }, [baseline]);

  function rescore(nextWatchlist: WatchlistState) {
    if (!snapshot) return;
    const result = assess(
      snapshot,
      activePlace(placesRef.current).baseline,
      previousRef.current,
      asWatchlist(nextWatchlist),
    );
    setAssessment(result);
    if (result.findings.length > 0 && !sameFindingSet(findingsRef.current, result.findings)) {
      const stamped = result.findings.map((item) => ({
        ...item,
        capturedAt: snapshot.capturedAt,
        snapshotId: `${snapshot.id}-watch`,
        source: snapshot.source,
        review: "unexplained" as const,
        placeName: activePlace(placesRef.current).name,
      }));
      const nextFindings = [...stamped, ...findingsRef.current].slice(0, 100);
      findingsRef.current = nextFindings;
      setFindings(nextFindings);
      persist(currentMemory({ findings: nextFindings, watchlist: nextWatchlist }));
    }
  }

  function chooseScenario(next: ScenarioId) {
    setMode("sample");
    setScenario(next);
    setTick(0);
    setPlaying(true);
    previousRef.current = snapshot;
  }

  function updatePlaces(next: PlaceBook) {
    placesRef.current = next;
    setPlaces(next);
    setPlaceNameDraft(activePlace(next).name);
    persist(currentMemory({ places: next }));
  }

  function resetMonitor() {
    const memory = emptyMemory();
    memory.watchlist = watchlist;
    placesRef.current = memory.places;
    timelineRef.current = [];
    findingsRef.current = [];
    previousRef.current = null;
    lastIngestedRef.current = null;
    setPlaces(memory.places);
    setTimeline([]);
    setFindings([]);
    setSnapshot(null);
    setAssessment(null);
    setSignalHistory([]);
    setHandovers([]);
    setFocusScanId(null);
    setPlaceNameDraft("Home lab");
    setMode("sample");
    setScenario("home");
    setTick(0);
    setPlaying(false);
    persist(memory);
  }

  function publishScoredScan(rawSnapshot: Snapshot) {
    const nextSnapshot = {
      ...rawSnapshot,
      id: uniqueSnapshotId(rawSnapshot, timelineRef.current),
    };
    const currentPlace = activePlace(placesRef.current);
    const scored = scoreHomeScan(
      nextSnapshot,
      currentPlace,
      previousRef.current,
      asWatchlist(watchlistRef.current),
    );
    if (!scored.scored || !scored.assessment) {
      setImportError(scored.reason ?? BASELINE_NOT_LOADED);
      return false;
    }

    const learnedBook = replaceActiveBaseline(placesRef.current, scored.baseline);
    const learnedPlaces = {
      ...learnedBook,
      places: learnedBook.places.map((place) =>
        place.id === "home" ? { ...place, hold: scored.hold } : place,
      ),
    };
    placesRef.current = learnedPlaces;
    setPlaces(learnedPlaces);
    previousRef.current = nextSnapshot;
    setSnapshot(nextSnapshot);
    setAssessment(scored.assessment);

    const scan: TimelineScan = {
      snapshot: nextSnapshot,
      placeId: currentPlace.id,
      placeName: currentPlace.name,
      level: scored.assessment.level,
      findingCodes: scored.assessment.findings.map((item) => item.code),
      findingKeys: scored.assessment.findings.flatMap((item) => (item.cellKey ? [item.cellKey] : [])),
    };
    const nextTimeline = [...timelineRef.current, scan].slice(-TIMELINE_LIMIT);
    timelineRef.current = nextTimeline;
    setTimeline(nextTimeline);
    applyChart(nextTimeline);

    let nextFindings = findingsRef.current;
    if (
      scored.assessment.findings.length > 0 &&
      !sameFindingSet(nextFindings, scored.assessment.findings)
    ) {
      const stamped = scored.assessment.findings.map((item) => ({
        ...item,
        capturedAt: nextSnapshot.capturedAt,
        snapshotId: nextSnapshot.id,
        source: nextSnapshot.source,
        review: "unexplained" as const,
        placeName: currentPlace.name,
      }));
      nextFindings = [...stamped, ...nextFindings].slice(0, 100);
      findingsRef.current = nextFindings;
      setFindings(nextFindings);
    }

    persist(currentMemory({ findings: nextFindings, timeline: nextTimeline, places: learnedPlaces }));
    return true;
  }

  function loadHomeLabBaseline(raw = importText) {
    try {
      if (raw.trim() === SAMPLE_IMPORT.trim()) {
        setImportError("The sample import is demonstration data. Load real home-lab scans.");
        return;
      }
      const snapshots = parseObservationImport(raw);
      if (snapshots.some((snapshot) => snapshot.cells.some((cell) => cell.cellId === 12034001))) {
        setImportError("The sample import is demonstration data. Load real home-lab scans.");
        return;
      }
      setImportError(null);
      setMode(snapshots.some((item) => item.source === "phone") ? "phone" : "import");
      setPlaying(false);

      let book = placesRef.current;
      const home = book.places.find((place) => place.id === "home");
      if (!home) return;
      if (home.labLoaded !== true) {
        book = {
          ...book,
          activePlaceId: "home",
          places: book.places.map((place) =>
            place.id === "home" ? { ...place, baseline: emptyPlaceBook().places[0].baseline, labLoaded: false } : place,
          ),
        };
        timelineRef.current = timelineRef.current.filter((scan) => scan.snapshot.source === "phone" || scan.snapshot.source === "import");
        setTimeline(timelineRef.current);
      }

      let baseline = book.places.find((place) => place.id === "home")?.baseline ?? emptyPlaceBook().places[0].baseline;
      for (const snapshot of snapshots) {
        const assessment = assess(snapshot, baseline, null, asWatchlist(watchlistRef.current));
        if (snapshot.cells.length > 0 && shouldLearn(assessment, baseline)) {
          baseline = learn(baseline, snapshot);
        }
      }
      book = replaceActiveBaseline({ ...book, activePlaceId: "home" }, baseline);
      book = setHomeLabLoaded(book, baseline.ready);
      book = {
        ...book,
        places: book.places.map((place) => (place.id === "home" ? { ...place, hold: null } : place)),
      };
      placesRef.current = book;
      setPlaces(book);
      setPlaceNameDraft(activePlace(book).name);
      setAssessment(null);
      setSnapshot(null);
      previousRef.current = null;
      persist(currentMemory({ places: book, timeline: timelineRef.current }));
      setImportError(null);
    } catch (error) {
      setImportError(error instanceof ImportError ? error.message : "The import could not be read.");
    }
  }

  function applyImport(raw = importText) {
    try {
      const snapshots = parseObservationImport(raw);
      const place = activePlace(placesRef.current);
      if (place.id === "home" && !homeLabBaselineLoaded(place)) {
        setImportError(BASELINE_NOT_LOADED);
        setPlaying(false);
        return;
      }
      setImportError(null);
      setMode(snapshots.some((item) => item.source === "phone") ? "phone" : "import");
      setPlaying(false);
      if (place.id === "home") {
        for (const item of snapshots) {
          if (!publishScoredScan(item)) break;
        }
        return;
      }
      for (const item of snapshots) ingest(item);
    } catch (error) {
      setImportError(error instanceof ImportError ? error.message : "The import could not be read.");
    }
  }

  function collectFromPhone() {
    setCollectBusy(true);
    setCollectNote(null);
    setImportError(null);
    void fetch("/api/collect")
      .then(async (response) => {
        const body = (await response.json()) as {
          ok?: boolean;
          reason?: string;
          snapshots?: Snapshot[];
        };
        if (!body.ok || !body.snapshots) {
          setCollectNote(body.reason ?? "The phone observations could not be read.");
          return;
        }
        const text = JSON.stringify({ source: "phone", snapshots: body.snapshots }, null, 2);
        setImportText(text);
        const place = activePlace(placesRef.current);
        if (place.id === "home" && !homeLabBaselineLoaded(place)) {
          setImportError(BASELINE_NOT_LOADED);
          setCollectNote("The phone scan was left unscored.");
          return;
        }
        applyImport(text);
        setCollectNote(`Scored ${body.snapshots.length} phone observation${body.snapshots.length === 1 ? "" : "s"}.`);
      })
      .catch(() => {
        setCollectNote("The collector did not answer.");
      })
      .finally(() => setCollectBusy(false));
  }

  function addWatch(kind: "cells" | "sites", raw: string, source: WatchSource = "manual") {
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0) {
      setWatchError("Enter a whole number.");
      return;
    }
    if (watchlist[kind].some((entry) => entry.id === value)) {
      setWatchError("That identifier is already on the watchlist.");
      return;
    }
    const next = { ...watchlist, [kind]: [...watchlist[kind], { id: value, source }] };
    watchlistRef.current = next;
    setWatchlist(next);
    setWatchError(null);
    setCellDraft("");
    setSiteDraft("");
    persist(currentMemory({ watchlist: next }));
    rescore(next);
  }

  function removeWatch(kind: "cells" | "sites", value: number) {
    const next = { ...watchlist, [kind]: watchlist[kind].filter((item) => item.id !== value) };
    watchlistRef.current = next;
    setWatchlist(next);
    persist(currentMemory({ watchlist: next }));
    rescore(next);
  }

  function reviewFinding(id: string, review: FindingReview) {
    const nextFindings = findingsRef.current.map((item) =>
      item.id === id ? { ...item, review } : item,
    );
    findingsRef.current = nextFindings;
    setFindings(nextFindings);
    persist(currentMemory({ findings: nextFindings }));
  }

  function showScan(snapshotId: string) {
    const scanId = snapshotId.endsWith("-watch") ? snapshotId.slice(0, -6) : snapshotId;
    setFocusScanId(scanId);
    setTab("timeline");
  }

  useEffect(() => {
    if (tab !== "timeline" || !focusScanId) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`scan-${focusScanId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tab, focusScanId]);

  if (!ready) {
    return (
      <main className="mx-auto flex min-h-full w-full max-w-6xl items-center px-4 py-16">
        <p className="text-muted-foreground">Opening the monitor…</p>
      </main>
    );
  }

  return (
    <div className="min-h-full bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs tracking-[0.22em] text-amber-300 uppercase">Canary</p>
            <h1 className="mt-1 text-2xl font-medium tracking-tight">Cell neighbourhood monitor</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Learns the cells that belong at the home lab and any later place, then explains scans that do not fit.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPlaying((value) => !value)} disabled={mode !== "sample"}>
              {playing && mode === "sample" ? "Pause sample" : "Play sample"}
            </Button>
            <Button variant="outline" onClick={resetMonitor}>
              Reset learning
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5">
        <div className="rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-amber-400/20">
          {mode === "sample"
            ? "Sample radio data for the home lab baseline. This browser cannot read a phone baseband, and these cell identities are not towers measured at the lab. Import a cell snapshot, or collect from a connected phone, to score real observations."
            : mode === "phone"
              ? "Scoring phone observations. Sample playback is paused."
              : "Scoring imported observations. Sample playback is paused."}
        </div>

        <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
          <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
            <TabsTrigger value="status">Status</TabsTrigger>
            <TabsTrigger value="cells">Cells</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="findings">Findings</TabsTrigger>
            <TabsTrigger value="watchlist">Watchlist</TabsTrigger>
            <TabsTrigger value="import">Import</TabsTrigger>
            <TabsTrigger value="method">Method</TabsTrigger>
            <TabsTrigger value="related">Related</TabsTrigger>
          </TabsList>

          <TabsContent value="status" className="mt-4 flex flex-col gap-4">
            <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <Card>
                <CardHeader>
                  <CardDescription>Current assessment · {place.name}</CardDescription>
                  <CardTitle className="flex flex-wrap items-center gap-3 text-3xl">
                    <span className={`rounded-full px-3 py-1 text-base ring-1 ${levelClass(level)}`}>
                      {place.id === "home" && !homeLabBaselineLoaded(place)
                        ? "Learning"
                        : baseline.ready
                          ? assessment
                            ? LEVEL_COPY[level].label
                            : "Baseline loaded"
                          : "Learning"}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <p className="text-muted-foreground">
                    {place.id === "home" && !homeLabBaselineLoaded(place)
                      ? "The home-lab baseline is not loaded. A scan stays unscored until that baseline is loaded."
                      : baseline.ready
                        ? assessment
                          ? LEVEL_COPY[level].summary
                          : "The home-lab baseline is loaded. Score a scan to judge it."
                        : `Canary is learning ${place.name}. ${learningLeft} more quiet scan${learningLeft === 1 ? "" : "s"} before it treats a new serving cell as unusual.`}
                  </p>
                  {assessment?.findings[0] ? (
                    <div className="rounded-lg bg-muted/60 p-3">
                      <p className="font-medium">{assessment.findings[0].title}</p>
                      <p className="mt-1 text-muted-foreground">{assessment.findings[0].detail}</p>
                    </div>
                  ) : null}
                  <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">Last scan</dt>
                      <dd>{snapshot ? formatWhen(snapshot.capturedAt) : "Waiting"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Learned cells</dt>
                      <dd>{knownCount}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Scans learned</dt>
                      <dd>{baseline.snapshotCount}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Saved scans</dt>
                      <dd>{timeline.length}</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Serving cell</CardTitle>
                  <CardDescription>
                    {serving ? "The cell the phone is attached to in this scan." : "No scan yet."}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {serving ? (
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-muted-foreground">Radio</dt>
                        <dd>{serving.rat}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Operator</dt>
                        <dd>{operatorLabel(serving)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Cell</dt>
                        <dd className="font-mono">{serving.cellId}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Area</dt>
                        <dd className="font-mono">{serving.area}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Band</dt>
                        <dd>{bandLabel(serving)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">PCI</dt>
                        <dd className="font-mono">{serving.pci ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Signal</dt>
                        <dd>
                          {serving.rsrp !== undefined ? `${serving.rsrp} dBm` : "—"}
                          {signalQuality(serving.rsrp) ? ` · ${signalQuality(serving.rsrp)}` : ""}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Quality</dt>
                        <dd>{serving.rsrq !== undefined ? `${serving.rsrq} dB` : "—"}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-muted-foreground">Known here</dt>
                        <dd>{baseline.ready ? (isKnownCell(baseline, serving) ? "Yes" : "No") : "Still learning"}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-muted-foreground">Start a sample or import a snapshot.</p>
                  )}
                  {serving ? (
                    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-amber-300"
                        style={{ width: `${signalPercent(serving.rsrp)}%` }}
                      />
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </section>

            <Card>
              <CardHeader>
                <CardTitle>Places</CardTitle>
                <CardDescription>
                  The first place is the home lab. Each place keeps its own baseline. Travel mode starts a new place when a scan matches none of the learned places. Scans here are sample or imported traces, not live lab readings. Phone location is not used.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={places.travelMode ? "default" : "outline"}
                    onClick={() => updatePlaces({ ...placesRef.current, travelMode: !placesRef.current.travelMode })}
                  >
                    {places.travelMode ? "Travel mode on" : "Travel mode off"}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {places.places.map((item) => (
                    <Button
                      key={item.id}
                      variant={item.id === places.activePlaceId ? "default" : "outline"}
                      onClick={() => updatePlaces({ ...placesRef.current, activePlaceId: item.id })}
                    >
                      {item.name}
                      {item.baseline.ready ? "" : " · learning"}
                    </Button>
                  ))}
                </div>
                <form
                  className="flex flex-col gap-2 sm:flex-row sm:items-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = placeNameDraft.trim();
                    if (!name) return;
                    updatePlaces({
                      ...placesRef.current,
                      places: placesRef.current.places.map((item) =>
                        item.id === placesRef.current.activePlaceId ? { ...item, name } : item,
                      ),
                    });
                  }}
                >
                  <div className="flex-1">
                    <Label htmlFor="place-name">Name for the active place</Label>
                    <Input
                      id="place-name"
                      value={placeNameDraft}
                      onChange={(event) => setPlaceNameDraft(event.target.value)}
                    />
                  </div>
                  <Button type="submit" variant="outline">
                    Save name
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Serving signal</CardTitle>
                <CardDescription>
                  Serving RSRP from the saved scans. A dashed mark is a handover onto a different cell.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SignalHistory samples={signalHistory} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Sample scenarios</CardTitle>
                <CardDescription>
                  Learn the home lab from the sample trace first. Turn travel mode on before playing another neighbourhood.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {SCENARIOS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => chooseScenario(item.id)}
                    className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                      mode === "sample" && scenario === item.id
                        ? "border-amber-300/60 bg-amber-300/10"
                        : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <p className="font-medium">{item.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{item.summary}</p>
                  </button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="cells" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Cells in the latest scan</CardTitle>
                <CardDescription>
                  {snapshot
                    ? `${snapshot.cells.length} cell${snapshot.cells.length === 1 ? "" : "s"} · ${formatWhen(snapshot.capturedAt)} · ${place.name}`
                    : "No scan yet."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!snapshot ? (
                  <p className="text-muted-foreground">Waiting for the first scan.</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {snapshot.cells.map((cell) => (
                      <li
                        key={`${cell.rat}-${cell.cellId}-${cell.pci ?? "x"}`}
                        className={`rounded-lg border px-3 py-3 ${
                          cell.serving ? "border-amber-300/50 bg-amber-300/5" : "border-border"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium">
                            {cell.serving ? "Serving" : "Neighbour"} · {cell.rat}
                          </p>
                          <p className="text-muted-foreground">
                            {baseline.ready ? (isKnownCell(baseline, cell) ? "Known here" : "Not learned") : "Learning"}
                          </p>
                        </div>
                        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                          <div>
                            <dt className="text-muted-foreground">Cell</dt>
                            <dd className="font-mono">{cell.cellId}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Site</dt>
                            <dd className="font-mono">{cell.rat === "LTE" ? lteSiteId(cell.cellId) : "—"}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Area</dt>
                            <dd className="font-mono">{cell.area}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Signal</dt>
                            <dd>
                              {cell.rsrp !== undefined ? `${cell.rsrp} dBm` : "—"}
                              {signalQuality(cell.rsrp) ? ` · ${signalQuality(cell.rsrp)}` : ""}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Band</dt>
                            <dd>{bandLabel(cell)}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">PCI</dt>
                            <dd className="font-mono">{cell.pci ?? "—"}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Channel</dt>
                            <dd className="font-mono">{cell.channel ?? "—"}</dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">RSRQ</dt>
                            <dd>{cell.rsrq !== undefined ? `${cell.rsrq} dB` : "—"}</dd>
                          </div>
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
                {snapshot?.baseband.length ? (
                  <div className="mt-4 rounded-lg bg-muted/50 p-3">
                    <p className="font-medium">Baseband notes</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                      {snapshot.baseband.map((event) => (
                        <li key={`${event.kind}-${event.detail}`}>{event.detail}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card className="mt-4">
              <CardHeader>
                <CardTitle>Serving-cell log</CardTitle>
                <CardDescription>
                  Each time the phone attaches to a different cell, the change is kept with the saved scans.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {handovers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No serving-cell change in the saved scans yet. Play Short walk to see a normal handover.</p>
                ) : (
                  <ul className="flex flex-col gap-2 text-sm">
                    {handovers.map((item) => (
                      <li key={`${item.at}-${item.from}-${item.to}`} className="rounded-lg border border-border px-3 py-2">
                        <p className="font-medium">
                          {item.from} → {item.to}
                        </p>
                        <p className="text-muted-foreground">{formatWhen(item.at)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="timeline" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Scan timeline</CardTitle>
                <CardDescription>
                  Every scored scan is kept here, including clear ones. The timeline survives a reload.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {timeline.length === 0 ? (
                  <p className="text-muted-foreground">No scans saved yet.</p>
                ) : (
                  [...timeline].reverse().map((scan) => {
                    const servingCell = scan.snapshot.cells.find((cell) => cell.serving);
                    const focused = focusScanId === scan.snapshot.id;
                    return (
                      <article
                        key={scan.snapshot.id}
                        id={`scan-${scan.snapshot.id}`}
                        className={`rounded-xl border p-4 ${
                          focused ? "border-amber-300/70 bg-amber-300/10" : "border-border"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className={levelClass(scan.level)}>{scan.level}</Badge>
                          <span className="text-xs text-muted-foreground">{formatWhen(scan.snapshot.capturedAt)}</span>
                          <span className="text-xs text-muted-foreground">{scan.placeName}</span>
                          <span className="text-xs text-muted-foreground">
                            {sourceLabel(scan.snapshot.source)}
                          </span>
                        </div>
                        <p className="mt-2 font-medium">
                          {servingCell ? cellLabel(servingCell) : "No serving cell"}
                        </p>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">{scan.snapshot.id}</p>
                        {focused ? (
                          <ul className="mt-3 flex flex-col gap-2 text-sm">
                            {scan.snapshot.cells.map((cell) => (
                              <li key={`${scan.snapshot.id}-${cell.rat}-${cell.cellId}`}>
                                {cell.serving ? "Serving" : "Neighbour"} · {cell.rat} {cell.cellId}
                                {cell.rsrp !== undefined ? ` · ${cell.rsrp} dBm` : ""}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </article>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="findings" className="mt-4">
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>Findings</CardTitle>
                  <CardDescription>
                    Changes worth reviewing. Mark a finding as expected, or leave it unexplained. Clear scans stay on the timeline.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  onClick={() => downloadJson("canary-findings.json", findings)}
                  disabled={findings.length === 0}
                >
                  Export
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {findings.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
                    <p className="font-medium">No findings yet</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      After a place is learned, play “New strong cell” or import a scan that does not fit.
                    </p>
                  </div>
                ) : (
                  findings.map((item) => (
                    <article key={item.id} className="rounded-xl border border-border p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={levelClass(item.level)}>{item.level}</Badge>
                        <Badge variant="outline">{REVIEW_COPY[item.review ?? "unexplained"]}</Badge>
                        <span className="text-xs text-muted-foreground">{formatWhen(item.capturedAt)}</span>
                        <span className="text-xs text-muted-foreground">
                          {sourceLabel(item.source)}
                        </span>
                        {item.placeName ? (
                          <span className="text-xs text-muted-foreground">{item.placeName}</span>
                        ) : null}
                      </div>
                      <h2 className="mt-2 font-medium">{item.title}</h2>
                      <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
                      <ul className="mt-2 space-y-1 font-mono text-xs text-muted-foreground">
                        {item.evidence.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                        {timeEvidence(timeline, item).map((line) => (
                          <li key={line}>
                            {line.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, (iso) => formatWhen(iso))}
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(Object.keys(REVIEW_COPY) as FindingReview[]).map((review) => (
                          <Button
                            key={review}
                            size="sm"
                            variant={item.review === review ? "default" : "outline"}
                            onClick={() => reviewFinding(item.id, review)}
                          >
                            {REVIEW_COPY[review]}
                          </Button>
                        ))}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button variant="outline" onClick={() => showScan(item.snapshotId)}>
                          Show scan
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => downloadJson(`canary-case-${item.snapshotId}.json`, caseFile(item, timeline))}
                        >
                          Export case
                        </Button>
                      </div>
                    </article>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="watchlist" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Watchlist</CardTitle>
                <CardDescription>
                  Add a cell identity or an LTE site identity you already have reason to watch. A match raises an alert. Each entry shows whether it was added by hand or from the CASTNET registry.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      addWatch("cells", cellDraft);
                    }}
                  >
                    <Label htmlFor="cell-id">Cell identity</Label>
                    <div className="flex gap-2">
                      <Input
                        id="cell-id"
                        inputMode="numeric"
                        value={cellDraft}
                        onChange={(event) => setCellDraft(event.target.value)}
                        placeholder="88001001"
                      />
                      <Button type="submit">Add</Button>
                    </div>
                  </form>
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      addWatch("sites", siteDraft);
                    }}
                  >
                    <Label htmlFor="site-id">LTE site identity</Label>
                    <div className="flex gap-2">
                      <Input
                        id="site-id"
                        inputMode="numeric"
                        value={siteDraft}
                        onChange={(event) => setSiteDraft(event.target.value)}
                        placeholder="343753"
                      />
                      <Button type="submit">Add</Button>
                    </div>
                  </form>
                </div>
                <div className="flex flex-col gap-2">
                  <Button
                    variant="outline"
                    disabled={registryBusy}
                    onClick={() => {
                      setRegistryBusy(true);
                      setRegistryNote(null);
                      void loadRegistry().then(({ cells, source }) => {
                        const current = watchlistRef.current;
                        const existing = new Set(current.cells.map((entry) => entry.id));
                        const added = cells
                          .map((cell) => cell.cid)
                          .filter((cid) => !existing.has(cid))
                          .map((cid) => ({ id: cid, source: "registry" as const }));
                        const next = { ...current, cells: [...current.cells, ...added] };
                        watchlistRef.current = next;
                        setWatchlist(next);
                        setRegistryCells(cells);
                        persist(currentMemory({ watchlist: next }));
                        rescore(next);
                        setRegistryNote(
                          source === "live"
                            ? `Added ${added.length} cell identities from the live CASTNET registry.`
                            : `Added ${added.length} cell identities from the May 2026 registry snapshot. GitHub did not answer.`,
                        );
                        setRegistryBusy(false);
                      });
                    }}
                  >
                    {registryBusy ? "Reading registry…" : "Add CASTNET registry cells"}
                  </Button>
                  {registryNote ? <p className="text-sm text-muted-foreground">{registryNote}</p> : null}
                </div>
                {watchError ? <p className="text-sm text-red-300">{watchError}</p> : null}
                {watchlist.cells.length === 0 && watchlist.sites.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing on the watchlist.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {watchlist.cells.map((entry) => (
                      <Button key={`cell-${entry.id}`} variant="outline" onClick={() => removeWatch("cells", entry.id)}>
                        Cell {entry.id} · {entry.source === "registry" ? "CASTNET registry" : "Added by hand"} · Remove
                      </Button>
                    ))}
                    {watchlist.sites.map((entry) => (
                      <Button key={`site-${entry.id}`} variant="outline" onClick={() => removeWatch("sites", entry.id)}>
                        Site {entry.id} · {entry.source === "registry" ? "CASTNET registry" : "Added by hand"} · Remove
                      </Button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="import" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Import observations</CardTitle>
                <CardDescription>
                  Load the home-lab baseline from real scans before scoring. If that baseline is not loaded, Score import leaves the scan unscored and does not change the baseline scan count. Each snapshot needs one serving cell. The collector does not transmit or change the phone.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  <Button variant="outline" onClick={collectFromPhone} disabled={collectBusy}>
                    {collectBusy ? "Reading phone…" : "Collect from phone"}
                  </Button>
                  {collectNote ? <p className="text-sm text-muted-foreground">{collectNote}</p> : null}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="import-file">Import file</Label>
                  <Input
                    id="import-file"
                    type="file"
                    accept=".json,application/json"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      void file.text().then((text) => {
                        setImportText(text);
                        setImportError(null);
                      });
                    }}
                  />
                </div>
                <Textarea
                  value={importText}
                  onChange={(event) => setImportText(event.target.value)}
                  className="min-h-64 font-mono text-xs"
                  spellCheck={false}
                />
                {importError ? <p className="text-sm text-red-300">{importError}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => loadHomeLabBaseline()}>
                    Load home-lab baseline
                  </Button>
                  <Button onClick={() => applyImport()}>Score import</Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setMode("sample");
                      setPlaying(true);
                      setImportError(null);
                    }}
                  >
                    Return to sample
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="method" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>How this monitor decides</CardTitle>
                <CardDescription>
                  Canary reports indicators consistent with a cell that does not belong. It does not identify a device or a person.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
                <p>
                  The read-only collector supplies the same snapshot Canary scores here: serving and neighbour cells from the phone’s own cell list. Baseband notes stay optional, and this collector does not read Shannon logs. This console is the judgment and review layer. The live view borrows the useful layout of a cell monitor such as NetMonster: serving cell first, neighbours beside it, band and signal quality, a short signal history, and a log of serving-cell changes.
                </p>
                <p>
                  The first place is the home lab. Quiet scans become a baseline for the active place. A cell seen repeatedly is treated as part of that place. Until real lab scans are imported, those quiet scans are sample traces, and the sample cell identities are not towers measured at the lab. After that, Canary looks for a new serving cell, a serving signal that stands apart from its neighbours and from the usual signal here, neighbours disappearing, a drop from LTE or 5G to 3G or 2G, an operator change while familiar cells remain, and baseband notes about identity requests or cipher changes.
                </p>
                <p>
                  A strong signal alone is not treated as an attack. Standing near a real tower is loud. A tracking area alone is not treated as a match either, because many legitimate cells share one.
                </p>
                <p>
                  Travel mode starts a new place when a scan matches none of the learned places, so a trip is learned instead of scored as a home-lab alert. Saved scans stay on this device, and a finding can be marked as travel, a new local tower, expected, or left unexplained.
                </p>
                <p>
                  Findings and the scan timeline stay on this device in the browser. Canary does not transmit, jam, or change the phone’s radio. Use it only for networks and devices you are allowed to observe.
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="related" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Related work</CardTitle>
                <CardDescription>
                  This console reviews one phone’s neighbourhood. The collection, the network, and the later forensic read live in these public repositories.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {RELATED_PROJECTS.map((project) => (
                  <a
                    key={project.href}
                    href={project.href}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-border px-4 py-3 hover:bg-muted/50"
                  >
                    <p className="font-medium">{project.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{project.role}</p>
                  </a>
                ))}
                {registryCells.length > 0 ? (
                  <div className="rounded-xl border border-border px-4 py-3">
                    <p className="font-medium">Registry cells now on the watchlist</p>
                    <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {registryCells.map((cell) => (
                        <li key={cell.cid}>
                          {cell.cid} · {cell.carrier} · {cell.region} · {cell.confidence}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
