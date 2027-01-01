import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cellKey } from "./engine/baseline";
import { scenarioSnapshot } from "./scenarios";
import { caseFile, chartFromTimeline, formatCaseTimestamp, scansAround, timeEvidence } from "./evidence";
import type { StoredFinding, TimelineScan } from "./engine/types";

function scan(
  id: string,
  scenario: "home" | "away",
  tick: number,
  codes: string[] = [],
): TimelineScan {
  const snapshot = { ...scenarioSnapshot(scenario, tick), id };
  const serving = snapshot.cells.find((cell) => cell.serving);
  return {
    snapshot,
    placeId: scenario === "home" ? "home" : "place-2",
    placeName: scenario === "home" ? "Home lab" : "Place 2",
    level: codes.length ? "watch" : "clear",
    findingCodes: codes,
    findingKeys: serving && codes.length ? [cellKey(serving)] : [],
  };
}

describe("time evidence", () => {
  it("reports dwell, return, and a repeated change", () => {
    const away = scenarioSnapshot("away", 1);
    const serving = away.cells.find((cell) => cell.serving)!;
    const timeline = [
      scan("h0", "home", 0),
      scan("a0", "away", 0, ["unknown-serving"]),
      scan("a1", "away", 1, ["unknown-serving"]),
      scan("h1", "home", 1),
      scan("a2", "away", 2, ["unknown-serving"]),
    ];
    const finding: StoredFinding = {
      id: "a0:unknown-serving",
      code: "unknown-serving",
      level: "watch",
      title: "Serving cell is new to this neighbourhood",
      detail: "test",
      evidence: [],
      cellKey: cellKey(serving),
      capturedAt: timeline[1].snapshot.capturedAt,
      snapshotId: "a0",
      source: "sample",
      review: "unexplained",
    };
    const lines = timeEvidence(timeline, finding).join(" ");
    assert.match(lines, /2 saved scans/);
    assert.match(lines, /returned/);
    assert.match(lines, /3 saved scans/);
  });

  it("exports the scans around a finding", () => {
    const timeline = [
      scan("h0", "home", 0),
      scan("h1", "home", 1),
      scan("a0", "away", 0, ["unknown-serving"]),
      scan("a1", "away", 1),
    ];
    const around = scansAround(timeline, "a0-watch", 1);
    assert.deepEqual(
      around.map((item) => item.snapshot.id),
      ["h1", "a0", "a1"],
    );
    const serving = timeline[2].snapshot.cells.find((cell) => cell.serving)!;
    const finding: StoredFinding = {
      id: "a0:unknown-serving",
      code: "unknown-serving",
      level: "watch",
      title: "Serving cell is new",
      detail: "test",
      evidence: [],
      cellKey: cellKey(serving),
      capturedAt: timeline[2].snapshot.capturedAt,
      snapshotId: "a0",
      source: "sample",
      review: "travel",
    };
    const exported = caseFile(finding, timeline);
    assert.equal(exported.finding.review, "travel");
    assert.ok(exported.scans.length >= 1);
    const evidence = exported.timeEvidence.join(" ");
    assert.match(evidence, /2026-12-21T12:00:\d\d\.000\+11:00/);
    assert.doesNotMatch(evidence, /2026-12-21T01:00:\d\d\.000Z/);
    assert.doesNotMatch(evidence, /21 Dec/);
    assert.match(exported.exportedAt, /\+11:00$/);
    assert.equal(exported.finding.capturedAt, formatCaseTimestamp(timeline[2].snapshot.capturedAt));
    assert.match(exported.scans[0]?.snapshot.capturedAt ?? "", /\+11:00$/);
    assert.doesNotMatch(exported.scans[0]?.snapshot.capturedAt ?? "", /Z$/);
  });

  it("marks a handover on the signal history", () => {
    const timeline = [scan("h0", "home", 0), scan("w4", "home", 0)];
    timeline[1] = {
      ...timeline[1],
      snapshot: { ...scenarioSnapshot("walk", 4), id: "w4" },
    };
    const chart = chartFromTimeline(timeline);
    assert.equal(chart.samples.at(-1)?.handover, true);
    assert.equal(chart.handovers.length, 1);
  });
});
