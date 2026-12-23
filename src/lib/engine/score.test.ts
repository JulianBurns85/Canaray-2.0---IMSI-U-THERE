import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyBaseline, learn } from "./baseline";
import { scoreHomeScan } from "./score";
import { scenarioSnapshot } from "../scenarios";
import type { Place } from "./types";

function homePlace(baseline = emptyBaseline(), labLoaded = false): Place {
  return { id: "home", name: "Home lab", baseline, labLoaded };
}

describe("home-lab score gate", () => {
  it("does not change the baseline scan count when a scan has no baseline", () => {
    const place = homePlace();
    const before = place.baseline.snapshotCount;
    const result = scoreHomeScan(scenarioSnapshot("home", 0), place, null, {
      cellIds: [],
      siteIds: [],
    });

    assert.equal(result.scored, false);
    assert.equal(result.assessment, null);
    assert.equal(result.baseline.snapshotCount, before);
    assert.equal(result.baseline.snapshotCount, 0);
    assert.equal(result.baseline.ready, false);
  });

  it("scores a scan only after the home-lab baseline is loaded", () => {
    let baseline = emptyBaseline();
    for (let tick = 0; tick < 6; tick += 1) baseline = learn(baseline, scenarioSnapshot("home", tick));
    const place = homePlace(baseline, true);
    const result = scoreHomeScan(scenarioSnapshot("home", 8), place, scenarioSnapshot("home", 7), {
      cellIds: [],
      siteIds: [],
    });

    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "clear");
    assert.equal(result.baseline.snapshotCount, 7);
  });
});
