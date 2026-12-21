import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyBaseline, learn } from "./engine/baseline";
import { assess, shouldLearn } from "./engine/detect";
import { scenarioSnapshot } from "./scenarios";
import { activePlace, emptyPlaceBook, placeOverlap, replaceActiveBaseline, resolvePlace } from "./places";
import type { Baseline, PlaceBook } from "./engine/types";

function learnScenario(scenario: "home" | "away", count = 6): Baseline {
  let baseline = emptyBaseline();
  for (let tick = 0; tick < count; tick += 1) {
    const snap = scenarioSnapshot(scenario, tick);
    const assessment = assess(snap, baseline, null, { cellIds: [], siteIds: [] });
    assert.equal(shouldLearn(assessment, baseline), true);
    baseline = learn(baseline, snap);
  }
  return baseline;
}

describe("place baselines", () => {
  it("does not match an away neighbourhood to the home baseline", () => {
    const book = emptyPlaceBook();
    const home = { ...book.places[0], baseline: learnScenario("home") };
    assert.equal(placeOverlap(home, scenarioSnapshot("home", 8)), 4);
    assert.equal(placeOverlap(home, scenarioSnapshot("away", 1)), 0);
  });

  it("starts a new place in travel mode instead of scoring the away scan against home", () => {
    let book: PlaceBook = emptyPlaceBook();
    book = replaceActiveBaseline(book, learnScenario("home"));
    book = { ...book, travelMode: true };
    book = resolvePlace(book, scenarioSnapshot("away", 1));
    assert.equal(book.places.length, 2);
    assert.equal(activePlace(book).name, "Place 2");
    assert.equal(activePlace(book).baseline.ready, false);

    const away = scenarioSnapshot("away", 1);
    const assessment = assess(away, activePlace(book).baseline, scenarioSnapshot("home", 7), {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(
      assessment.findings.some((item) => item.code === "unknown-serving"),
      false,
    );
  });

  it("keeps scoring against home when travel mode is off", () => {
    let book = emptyPlaceBook();
    book = replaceActiveBaseline(book, learnScenario("home"));
    book = resolvePlace(book, scenarioSnapshot("away", 1));
    assert.equal(book.places.length, 1);
    assert.equal(activePlace(book).id, "home");
    const assessment = assess(scenarioSnapshot("away", 1), activePlace(book).baseline, null, {
      cellIds: [],
      siteIds: [],
    });
    assert.ok(assessment.findings.some((item) => item.code === "unknown-serving"));
  });

  it("returns home even if the travel place is still learning", () => {
    let book: PlaceBook = emptyPlaceBook();
    book = replaceActiveBaseline(book, learnScenario("home"));
    book = { ...book, travelMode: true };
    book = resolvePlace(book, scenarioSnapshot("away", 1));
    assert.equal(activePlace(book).baseline.ready, false);
    book = resolvePlace(book, scenarioSnapshot("home", 9));
    assert.equal(activePlace(book).id, "home");
  });

  it("returns to the home place when home cells are seen again", () => {
    let book: PlaceBook = emptyPlaceBook();
    book = replaceActiveBaseline(book, learnScenario("home"));
    book = { ...book, travelMode: true };
    book = resolvePlace(book, scenarioSnapshot("away", 1));
    let awayBaseline = emptyBaseline();
    for (let tick = 0; tick < 6; tick += 1) {
      awayBaseline = learn(awayBaseline, scenarioSnapshot("away", tick));
    }
    book = replaceActiveBaseline(book, awayBaseline);
    book = resolvePlace(book, scenarioSnapshot("home", 9));
    assert.equal(activePlace(book).id, "home");
  });
});
