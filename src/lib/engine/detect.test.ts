import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyBaseline, learn } from "./baseline";
import { assess, shouldLearn } from "./detect";
import { parseObservationImport } from "./parse";
import { scenarioSnapshot } from "../scenarios";
import type { Baseline, Snapshot } from "./types";

function learnHome(count = 6): Baseline {
  let baseline = emptyBaseline();
  for (let tick = 0; tick < count; tick += 1) {
    const snap = scenarioSnapshot("home", tick);
    const assessment = assess(snap, baseline, null, { cellIds: [], siteIds: [] });
    assert.equal(shouldLearn(assessment, baseline), true);
    baseline = learn(baseline, snap);
  }
  return baseline;
}

describe("canary detection", () => {
  it("stays clear on the learned home lab sample", () => {
    const baseline = learnHome();
    assert.equal(baseline.ready, true);
    const assessment = assess(scenarioSnapshot("home", 8), baseline, scenarioSnapshot("home", 7), {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(assessment.level, "clear");
    assert.equal(assessment.findings.length, 0);
  });

  it("treats a normal handover as clear", () => {
    const baseline = learnHome();
    let previous: Snapshot | null = null;
    for (let tick = 0; tick < 6; tick += 1) {
      const snap = scenarioSnapshot("walk", tick);
      const assessment = assess(snap, baseline, previous, { cellIds: [], siteIds: [] });
      previous = snap;
      if (tick >= 4) {
        assert.equal(assessment.level, "clear");
      }
    }
  });

  it("marks a serving cell this place has never served as new, not clear", () => {
    const baseline = learnHome();
    const home = scenarioSnapshot("home", 7);
    const unseen: Snapshot = {
      ...home,
      cells: home.cells.map((cell) =>
        cell.serving ? { ...cell, cellId: cell.cellId + 17, pci: 324, channel: 450 } : cell,
      ),
    };
    const assessment = assess(unseen, baseline, home, { cellIds: [], siteIds: [] });
    assert.equal(assessment.level, "new");
    assert.notEqual(assessment.level, "clear");
    assert.ok(assessment.findings.some((item) => item.code === "unknown-serving" && item.level === "new"));
  });

  it("raises an alert pattern when a new strong cell takes over", () => {
    const baseline = learnHome();
    const previous = scenarioSnapshot("home", 7);
    const assessment = assess(scenarioSnapshot("strong-cell", 1), baseline, previous, {
      cellIds: [],
      siteIds: [],
    });
    const codes = assessment.findings.map((item) => item.code);
    assert.ok(codes.includes("unknown-serving"));
    assert.ok(codes.includes("neighbors-gone"));
    assert.ok(codes.includes("identity-while-registered"));
    assert.ok(assessment.level === "elevated" || assessment.level === "alert");
  });

  it("flags a downgrade onto an unfamiliar GSM cell", () => {
    const baseline = learnHome();
    const assessment = assess(
      scenarioSnapshot("downgrade", 1),
      baseline,
      scenarioSnapshot("home", 7),
      { cellIds: [], siteIds: [] },
    );
    assert.ok(assessment.findings.some((item) => item.code === "rat-downgrade"));
    assert.equal(assessment.level, "alert");
  });

  it("drops the live badge after the first downgrade scan while the stored finding stays an alert", () => {
    const baseline = learnHome();
    const first = assess(
      scenarioSnapshot("downgrade", 1),
      baseline,
      scenarioSnapshot("home", 7),
      { cellIds: [], siteIds: [] },
    );
    const second = assess(
      scenarioSnapshot("downgrade", 2),
      baseline,
      scenarioSnapshot("downgrade", 1),
      { cellIds: [], siteIds: [] },
    );
    assert.equal(first.level, "alert");
    assert.ok(first.findings.some((item) => item.code === "rat-downgrade" && item.level === "alert"));
    assert.equal(
      second.findings.some((item) => item.code === "rat-downgrade"),
      false,
    );
    assert.equal(second.level, "elevated");
  });

  it("does not treat a strong known cell as an alert by itself", () => {
    let baseline = learnHome();
    const close: Snapshot = {
      ...scenarioSnapshot("home", 9),
      cells: scenarioSnapshot("home", 9).cells.map((cell) =>
        cell.serving ? { ...cell, rsrp: -64 } : cell,
      ),
    };
    // Teach the baseline that this serving cell is sometimes loud.
    for (let i = 0; i < 3; i += 1) baseline = learn(baseline, close);
    const assessment = assess(close, baseline, scenarioSnapshot("home", 8), {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(
      assessment.findings.some((item) => item.level === "alert"),
      false,
    );
  });

  it("does not treat a shared tracking area as a watchlist match", () => {
    const baseline = learnHome();
    const home = scenarioSnapshot("home", 2);
    const sameArea = {
      ...home,
      cells: home.cells.map((cell) =>
        cell.serving ? { ...cell, cellId: 12034999 } : cell,
      ),
    };
    const assessment = assess(sameArea, baseline, home, {
      cellIds: [12034001],
      siteIds: [],
    });
    assert.equal(
      assessment.findings.some((item) => item.code === "watchlist-cell"),
      false,
    );
  });

  it("matches a watchlist cell", () => {
    const baseline = learnHome();
    const assessment = assess(scenarioSnapshot("home", 2), baseline, null, {
      cellIds: [12034001],
      siteIds: [],
    });
    assert.equal(assessment.level, "alert");
    assert.ok(assessment.findings.some((item) => item.code === "watchlist-cell"));
  });

  it("rejects an import with no serving cell", () => {
    assert.throws(
      () =>
        parseObservationImport(
          JSON.stringify({
            cells: [{ rat: "LTE", mcc: "505", mnc: "01", area: 1, cellId: 2, serving: false }],
          }),
        ),
      /serving cell/,
    );
  });
});
