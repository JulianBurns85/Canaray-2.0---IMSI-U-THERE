import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { emptyBaseline, learn } from "./engine/baseline";
import { scenarioSnapshot } from "./scenarios";
import { loadMemory, saveMemory, TIMELINE_LIMIT, type MonitorMemory } from "./monitor-store";
import { emptyPlaceBook } from "./places";
import type { TimelineScan } from "./engine/types";

const KEY = "canary-monitor-v1";

function installStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => {
          data.set(key, value);
        },
      },
    },
  });
}

function sampleScan(index: number): TimelineScan {
  const snapshot = { ...scenarioSnapshot("home", index % 8), id: `stored-${index}` };
  return {
    snapshot,
    placeId: "home",
    placeName: "Home lab",
    level: "clear",
    findingCodes: [],
    findingKeys: [],
  };
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("saved monitor memory", () => {
  it("migrates a single baseline and numeric watchlist into the home lab", () => {
    let baseline = emptyBaseline();
    for (let tick = 0; tick < 6; tick += 1) baseline = learn(baseline, scenarioSnapshot("home", tick));
    installStorage({
      [KEY]: JSON.stringify({
        baseline,
        findings: [
          {
            id: "old-finding",
            code: "unknown-serving",
            level: "watch",
            title: "Serving cell is new",
            detail: "sample",
            evidence: [],
            capturedAt: "2026-12-21T01:00:00.000Z",
            snapshotId: "old-0",
            source: "sample",
          },
        ],
        watchlist: { cellIds: [12034001], siteIds: [47046] },
      }),
    });

    const memory = loadMemory();
    assert.equal(memory.places.places.length, 1);
    assert.equal(memory.places.places[0]?.id, "home");
    assert.equal(memory.places.places[0]?.name, "Home lab");
    assert.equal(memory.places.places[0]?.baseline.ready, true);
    assert.equal(memory.places.places[0]?.baseline.snapshotCount, 6);
    assert.equal(memory.places.travelMode, false);
    assert.equal(memory.findings[0]?.review, "unexplained");
    assert.deepEqual(memory.watchlist.cells, [{ id: 12034001, source: "manual" }]);
    assert.deepEqual(memory.watchlist.sites, [{ id: 47046, source: "manual" }]);
    assert.equal(memory.timeline.length, 0);
  });

  it("renames a stored Home place to Home lab", () => {
    const book = emptyPlaceBook();
    book.places[0].name = "Home";
    installStorage({
      [KEY]: JSON.stringify({
        places: book,
        timeline: [],
        findings: [],
        watchlist: { cells: [], sites: [] },
      }),
    });
    assert.equal(loadMemory().places.places[0]?.name, "Home lab");
  });

  it("keeps only the newest 200 scans", () => {
    const memory: MonitorMemory = {
      places: emptyPlaceBook(),
      timeline: Array.from({ length: TIMELINE_LIMIT + 5 }, (_, index) => sampleScan(index)),
      findings: [],
      watchlist: { cells: [], sites: [] },
    };
    installStorage();
    saveMemory(memory);
    const loaded = loadMemory();
    assert.equal(loaded.timeline.length, TIMELINE_LIMIT);
    assert.equal(loaded.timeline[0]?.snapshot.id, "stored-5");
    assert.equal(loaded.timeline.at(-1)?.snapshot.id, `stored-${TIMELINE_LIMIT + 4}`);
  });
});
