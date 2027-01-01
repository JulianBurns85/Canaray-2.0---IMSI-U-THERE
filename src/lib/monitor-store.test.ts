import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyBaseline, learn } from "./engine/baseline";
import { scenarioSnapshot } from "./scenarios";
import {
  emptyMemory,
  KEY,
  loadMemory,
  saveMemory,
  TIMELINE_LIMIT,
  type KeyValueStore,
  type MonitorMemory,
} from "./monitor-store";
import { emptyPlaceBook } from "./places";
import type { TimelineScan } from "./engine/types";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(initial));
  return {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
  };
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

describe("saved monitor memory", () => {
  it("migrates a single baseline and numeric watchlist into the home lab", async () => {
    let baseline = emptyBaseline();
    for (let tick = 0; tick < 6; tick += 1) baseline = learn(baseline, scenarioSnapshot("home", tick));
    const store = memoryStore({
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

    const memory = await loadMemory(store);
    assert.equal(memory.places.places.length, 1);
    assert.equal(memory.places.places[0]?.id, "home");
    assert.equal(memory.places.places[0]?.name, "Home lab");
    assert.equal(memory.places.places[0]?.baseline.ready, true);
    assert.equal(memory.findings[0]?.review, "unexplained");
    assert.deepEqual(memory.watchlist.cells, [{ id: 12034001, source: "manual" }]);
  });

  it("keeps only the newest 200 scans", async () => {
    const store = memoryStore();
    const memory: MonitorMemory = {
      ...emptyMemory(),
      places: emptyPlaceBook(),
      timeline: Array.from({ length: TIMELINE_LIMIT + 5 }, (_, index) => sampleScan(index)),
    };
    await saveMemory(store, memory);
    const loaded = await loadMemory(store);
    assert.equal(loaded.timeline.length, TIMELINE_LIMIT);
    assert.equal(loaded.timeline[0]?.snapshot.id, "stored-5");
  });
});
