import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyMemory } from "./monitor-store";
import { observeScan } from "./observe";
import { scenarioSnapshot } from "./scenarios";

describe("phone observe loop", () => {
  it("learns the home lab from four phone scans, then scores the next scan", () => {
    let memory = emptyMemory();
    for (let tick = 0; tick < 4; tick += 1) {
      const result = observeScan(memory, { ...scenarioSnapshot("home", tick), source: "phone" });
      memory = result.memory;
      assert.equal(result.scored, false);
      assert.equal(result.learning, tick < 3);
    }

    const home = memory.places.places.find((place) => place.id === "home");
    assert.equal(home?.baseline.ready, true);
    assert.equal(home?.labLoaded, true);
    assert.equal(memory.timeline.length, 4);

    const scored = observeScan(memory, { ...scenarioSnapshot("home", 8), source: "phone" });
    assert.equal(scored.scored, true);
    assert.equal(scored.assessment?.level, "clear");
    assert.equal(scored.memory.timeline.length, 5);
  });

  it("does not store identity or location fields on a phone snapshot", () => {
    const result = observeScan(emptyMemory(), { ...scenarioSnapshot("home", 0), source: "phone" });
    const text = JSON.stringify(result.memory);
    for (const banned of ["imsi", "imei", "msisdn", "latitude", "longitude", "gps"]) {
      assert.equal(text.toLowerCase().includes(banned), false);
    }
  });
});
