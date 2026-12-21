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
  cellKey,
  emptyBaseline,
  isKnownCell,
  learn,
  lteSiteId,
} from "@/lib/engine/baseline";
import { assess, shouldLearn } from "@/lib/engine/detect";
import { ImportError, parseObservationImport } from "@/lib/engine/parse";
import type {
  Assessment,
  Baseline,
  Cell,
  Level,
  Snapshot,
  StoredFinding,
  Watchlist,
} from "@/lib/engine/types";
import { emptyMemory, loadMemory, saveMemory } from "@/lib/monitor-store";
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
    summary: "The current scan matches the neighbourhood Canary has learned.",
  },
  watch: {
    label: "Watch",
    summary: "Something changed. It may be ordinary. Keep the scan and see if it repeats.",
  },
  elevated: {
    label: "Elevated",
    summary: "Several signs do not fit the learned neighbourhood. Review the evidence before treating this as settled.",
  },
  alert: {
    label: "Alert",
    summary: "A watchlist match, a cipher problem, or a downgrade onto an unfamiliar cell. This is an indicator, not proof.",
  },
};

function levelClass(level: Level): string {
  if (level === "alert") return "bg-red-500/15 text-red-300 ring-red-500/30";
  if (level === "elevated") return "bg-orange-500/15 text-orange-200 ring-orange-500/30";
  if (level === "watch") return "bg-amber-400/15 text-amber-200 ring-amber-400/30";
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

function operatorLabel(cell: Cell): string {
  if (cell.mcc === "505" && cell.mnc === "01") return "505-01 · Telstra";
  if (cell.mcc === "505" && cell.mnc === "02") return "505-02 · Optus";
  if (cell.mcc === "505" && cell.mnc === "03") return "505-03 · Vodafone";
  return `${cell.mcc}-${cell.mnc}`;
}

type SignalSample = {
  at: string;
  rsrp: number;
  cellId: number;
};

type Handover = {
  at: string;
  from: string;
  to: string;
};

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

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="80"
        preserveAspectRatio="none"
        className="block h-20 w-full text-amber-300"
        role="img"
        aria-label="Serving signal history"
      >
        <polyline fill="none" stroke="currentColor" strokeWidth="2" points={points} />
      </svg>
      <p className="text-xs text-muted-foreground">
        Serving RSRP from {samples[0]?.rsrp} dBm to {samples[samples.length - 1]?.rsrp} dBm across the last {samples.length} scans.
      </p>
    </div>
  );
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

export function CanaryConsole() {
  const [ready, setReady] = useState(false);
  const [baseline, setBaseline] = useState<Baseline>(emptyBaseline);
  const [findings, setFindings] = useState<StoredFinding[]>([]);
  const [watchlist, setWatchlist] = useState<Watchlist>({ cellIds: [], siteIds: [] });
  const [scenario, setScenario] = useState<ScenarioId>("home");
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [mode, setMode] = useState<"sample" | "import">("sample");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [importText, setImportText] = useState(SAMPLE_IMPORT);
  const [importError, setImportError] = useState<string | null>(null);
  const [cellDraft, setCellDraft] = useState("");
  const [siteDraft, setSiteDraft] = useState("");
  const [watchError, setWatchError] = useState<string | null>(null);
  const [registryCells, setRegistryCells] = useState<RegistryCell[]>([]);
  const [registryNote, setRegistryNote] = useState<string | null>(null);
  const [registryBusy, setRegistryBusy] = useState(false);
  const [signalHistory, setSignalHistory] = useState<SignalSample[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);

  const baselineRef = useRef(baseline);
  const watchlistRef = useRef(watchlist);
  const findingsRef = useRef(findings);
  const previousRef = useRef<Snapshot | null>(null);
  const lastIngestedRef = useRef<string | null>(null);

  function persist(next: { baseline: Baseline; findings: StoredFinding[]; watchlist: Watchlist }) {
    saveMemory(next);
  }

  function ingest(nextSnapshot: Snapshot) {
    if (lastIngestedRef.current === nextSnapshot.id) return;
    lastIngestedRef.current = nextSnapshot.id;
    const currentBaseline = baselineRef.current;
    const result = assess(
      nextSnapshot,
      currentBaseline,
      previousRef.current,
      watchlistRef.current,
    );
    const previousServing = previousRef.current?.cells.find((cell) => cell.serving) ?? null;
    previousRef.current = nextSnapshot;
    setSnapshot(nextSnapshot);
    setAssessment(result);

    if (result.serving?.rsrp !== undefined) {
      const sample = {
        at: nextSnapshot.capturedAt,
        rsrp: result.serving.rsrp,
        cellId: result.serving.cellId,
      };
      setSignalHistory((current) => [...current, sample].slice(-30));
    }
    if (previousServing && result.serving && cellKey(previousServing) !== cellKey(result.serving)) {
      setHandovers((current) =>
        [
          {
            at: nextSnapshot.capturedAt,
            from: cellLabel(previousServing),
            to: cellLabel(result.serving!),
          },
          ...current,
        ].slice(0, 20),
      );
    }

    let nextBaseline = currentBaseline;
    if (nextSnapshot.cells.length > 0 && shouldLearn(result, currentBaseline)) {
      nextBaseline = learn(currentBaseline, nextSnapshot);
      baselineRef.current = nextBaseline;
      setBaseline(nextBaseline);
    }

    let nextFindings = findingsRef.current;
    if (result.findings.length > 0 && !sameFindingSet(nextFindings, result.findings)) {
      const stamped = result.findings.map((item) => ({
        ...item,
        capturedAt: nextSnapshot.capturedAt,
        snapshotId: nextSnapshot.id,
        source: nextSnapshot.source,
      }));
      nextFindings = [...stamped, ...nextFindings].slice(0, 100);
      findingsRef.current = nextFindings;
      setFindings(nextFindings);
    }

    persist({
      baseline: nextBaseline,
      findings: nextFindings,
      watchlist: watchlistRef.current,
    });
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const memory = loadMemory();
      baselineRef.current = memory.baseline;
      findingsRef.current = memory.findings;
      watchlistRef.current = memory.watchlist;
      setBaseline(memory.baseline);
      setFindings(memory.findings);
      setWatchlist(memory.watchlist);
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!ready || !playing || mode !== "sample") return;
    ingest(scenarioSnapshot(scenario, tick));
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

  function rescore(nextWatchlist: Watchlist) {
    if (!snapshot) return;
    const result = assess(snapshot, baselineRef.current, previousRef.current, nextWatchlist);
    setAssessment(result);
    if (result.findings.length > 0 && !sameFindingSet(findingsRef.current, result.findings)) {
      const stamped = result.findings.map((item) => ({
        ...item,
        capturedAt: snapshot.capturedAt,
        snapshotId: `${snapshot.id}-watch`,
        source: snapshot.source,
      }));
      const nextFindings = [...stamped, ...findingsRef.current].slice(0, 100);
      findingsRef.current = nextFindings;
      setFindings(nextFindings);
      persist({
        baseline: baselineRef.current,
        findings: nextFindings,
        watchlist: nextWatchlist,
      });
    }
  }

  function chooseScenario(next: ScenarioId) {
    setMode("sample");
    setScenario(next);
    setTick(0);
    setPlaying(true);
    previousRef.current = snapshot;
  }

  function resetMonitor() {
    const memory = emptyMemory();
    memory.watchlist = watchlist;
    baselineRef.current = memory.baseline;
    findingsRef.current = [];
    previousRef.current = null;
    lastIngestedRef.current = null;
    setBaseline(memory.baseline);
    setFindings([]);
    setSnapshot(null);
    setAssessment(null);
    setSignalHistory([]);
    setHandovers([]);
    setMode("sample");
    setScenario("home");
    setTick(0);
    setPlaying(true);
    persist({ baseline: memory.baseline, findings: [], watchlist });
  }

  function applyImport() {
    try {
      const snapshots = parseObservationImport(importText);
      setImportError(null);
      setMode("import");
      setPlaying(false);
      for (const item of snapshots) ingest(item);
    } catch (error) {
      setImportError(error instanceof ImportError ? error.message : "The import could not be read.");
    }
  }

  function addWatch(kind: "cellIds" | "siteIds", raw: string) {
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0) {
      setWatchError("Enter a whole number.");
      return;
    }
    if (watchlist[kind].includes(value)) {
      setWatchError("That identifier is already on the watchlist.");
      return;
    }
    const next = { ...watchlist, [kind]: [...watchlist[kind], value] };
    watchlistRef.current = next;
    setWatchlist(next);
    setWatchError(null);
    setCellDraft("");
    setSiteDraft("");
    persist({ baseline, findings, watchlist: next });
    rescore(next);
  }

  function removeWatch(kind: "cellIds" | "siteIds", value: number) {
    const next = { ...watchlist, [kind]: watchlist[kind].filter((item) => item !== value) };
    watchlistRef.current = next;
    setWatchlist(next);
    persist({ baseline, findings, watchlist: next });
    rescore(next);
  }

  function exportFindings() {
    const blob = new Blob([JSON.stringify(findings, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "canary-findings.json";
    link.click();
    URL.revokeObjectURL(url);
  }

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
              Learns the cells that belong where you are, then explains scans that do not fit.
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
            ? "Sample radio data. This browser cannot read a phone baseband, so Canary is playing demonstration scans. Import a cell snapshot to score your own observations."
            : "Scoring imported observations. Sample playback is paused."}
        </div>

        <Tabs defaultValue="status">
          <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
            <TabsTrigger value="status">Status</TabsTrigger>
            <TabsTrigger value="cells">Cells</TabsTrigger>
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
                  <CardDescription>Current assessment</CardDescription>
                  <CardTitle className="flex flex-wrap items-center gap-3 text-3xl">
                    <span className={`rounded-full px-3 py-1 text-base ring-1 ${levelClass(level)}`}>
                      {baseline.ready ? LEVEL_COPY[level].label : "Learning"}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <p className="text-muted-foreground">
                    {baseline.ready
                      ? LEVEL_COPY[level].summary
                      : `Canary is learning this neighbourhood. ${learningLeft} more quiet scan${learningLeft === 1 ? "" : "s"} before it treats a new serving cell as unusual.`}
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
                      <dt className="text-muted-foreground">Findings kept</dt>
                      <dd>{findings.length}</dd>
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
                <CardTitle>Serving signal</CardTitle>
                <CardDescription>A short history of the attached cell’s RSRP, the way a cell monitor plots reception.</CardDescription>
              </CardHeader>
              <CardContent>
                <SignalHistory samples={signalHistory} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Sample scenarios</CardTitle>
                <CardDescription>
                  Learn on the home neighbourhood first. Then play a change and watch the assessment.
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
                    ? `${snapshot.cells.length} cell${snapshot.cells.length === 1 ? "" : "s"} · ${formatWhen(snapshot.capturedAt)}`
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
                  Each time the phone attaches to a different cell, the change is kept here for this session.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {handovers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No serving-cell change in this session yet. Play Short walk to see a normal handover.</p>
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

          <TabsContent value="findings" className="mt-4">
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>Findings</CardTitle>
                  <CardDescription>Changes worth reviewing. Clear scans are not stored.</CardDescription>
                </div>
                <Button variant="outline" onClick={exportFindings} disabled={findings.length === 0}>
                  Export
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {findings.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
                    <p className="font-medium">No findings yet</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      After the neighbourhood is learned, play “New strong cell” or import a scan that does not fit.
                    </p>
                  </div>
                ) : (
                  findings.map((item) => (
                    <article key={item.id} className="rounded-xl border border-border p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={levelClass(item.level)}>{item.level}</Badge>
                        <span className="text-xs text-muted-foreground">{formatWhen(item.capturedAt)}</span>
                        <span className="text-xs text-muted-foreground">
                          {item.source === "sample" ? "Sample" : "Import"}
                        </span>
                      </div>
                      <h2 className="mt-2 font-medium">{item.title}</h2>
                      <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
                      <ul className="mt-2 space-y-1 font-mono text-xs text-muted-foreground">
                        {item.evidence.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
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
                  Add a cell identity or an LTE site identity you already have reason to watch. A match raises an alert. The list starts empty.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      addWatch("cellIds", cellDraft);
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
                      addWatch("siteIds", siteDraft);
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
                        const incoming = cells.map((cell) => cell.cid);
                        const next = {
                          ...watchlistRef.current,
                          cellIds: [...new Set([...watchlistRef.current.cellIds, ...incoming])],
                        };
                        watchlistRef.current = next;
                        setWatchlist(next);
                        setRegistryCells(cells);
                        persist({ baseline, findings, watchlist: next });
                        rescore(next);
                        setRegistryNote(
                          source === "live"
                            ? `Added ${incoming.length} cell identities from the live CASTNET registry.`
                            : `Added ${incoming.length} cell identities from the May 2026 registry snapshot. GitHub did not answer.`,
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
                {watchlist.cellIds.length === 0 && watchlist.siteIds.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing on the watchlist.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {watchlist.cellIds.map((id) => (
                      <Button key={`cell-${id}`} variant="outline" onClick={() => removeWatch("cellIds", id)}>
                        Cell {id} · Remove
                      </Button>
                    ))}
                    {watchlist.siteIds.map((id) => (
                      <Button key={`site-${id}`} variant="outline" onClick={() => removeWatch("siteIds", id)}>
                        Site {id} · Remove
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
                  Paste one snapshot, a list of snapshots, or an object with a snapshots list. Each snapshot needs one serving cell.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Textarea
                  value={importText}
                  onChange={(event) => setImportText(event.target.value)}
                  className="min-h-64 font-mono text-xs"
                  spellCheck={false}
                />
                {importError ? <p className="text-sm text-red-300">{importError}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={applyImport}>Score import</Button>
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
                  A phone collector would supply the same snapshot Canary scores here: serving and neighbour cells, plus optional baseband notes. This console is the judgment and review layer. The live view borrows the useful layout of a cell monitor such as NetMonster: serving cell first, neighbours beside it, band and signal quality, a short signal history, and a log of serving-cell changes.
                </p>
                <p>
                  The first quiet scans become a baseline. A cell seen repeatedly is treated as part of the neighbourhood. After that, Canary looks for a new serving cell, a serving signal that stands apart from its neighbours and from the usual signal here, neighbours disappearing, a drop from LTE or 5G to 3G or 2G, an operator change while familiar cells remain, and baseband notes about identity requests or cipher changes.
                </p>
                <p>
                  A strong signal alone is not treated as an attack. Standing near a real tower is loud. A tracking area alone is not treated as a match either, because many legitimate cells share one.
                </p>
                <p>
                  Findings stay on this device in the browser. Canary does not transmit, jam, or change the phone’s radio. Use it only for networks and devices you are allowed to observe.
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
