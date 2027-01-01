import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyBaseline, learn } from "./baseline";
import { knownCellHoldReason, scoreHomeScan } from "./score";
import { scenarioSnapshot } from "../scenarios";
import type { Place, Snapshot } from "./types";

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
    for (let tick = 0; tick < 4; tick += 1) baseline = learn(baseline, scenarioSnapshot("home", tick));
    const place = homePlace(baseline, true);
    const result = scoreHomeScan(scenarioSnapshot("home", 8), place, scenarioSnapshot("home", 7), {
      cellIds: [],
      siteIds: [],
    });

    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "clear");
    assert.equal(result.baseline.snapshotCount, 5);
  });

  it("treats four home-lab scans as a ready baseline", () => {
    const place = homeLabPlace();
    assert.equal(place.baseline.snapshotCount, 4);
    assert.equal(place.baseline.ready, true);
    assert.equal(place.labLoaded, true);
  });
});

function homeLabPlace(): Place {
  const scans = [
    [-105, -6],
    [-103, -6],
    [-101, -6],
    [-101, -7],
  ] as const;
  let baseline = emptyBaseline();
  for (const [rsrp, rsrq] of scans) {
    baseline = learn(baseline, {
      id: `home-${baseline.snapshotCount}`,
      capturedAt: "2026-12-22T23:49:57+11:00",
      source: "phone",
      cells: [
        {
          rat: "LTE",
          mcc: "505",
          mnc: "01",
          area: 12365,
          cellId: 143653919,
          pci: 342,
          channel: 3148,
          rsrp,
          rsrq,
          serving: true,
        },
      ],
      baseband: [],
    });
  }
  return { id: "home", name: "Home lab", baseline, labLoaded: true, hold: null };
}

function servingScan(cellId: number, rsrp: number, rsrq: number, area = 12365): Snapshot {
  return {
    id: `scan-${cellId}-${rsrp}`,
    capturedAt: "2026-12-23T00:32:00+11:00",
    source: "phone",
    cells: [
      {
        rat: "LTE",
        mcc: "505",
        mnc: "01",
        area,
        cellId,
        pci: cellId === 143653919 ? 342 : 324,
        channel: cellId === 143653919 ? 3148 : 450,
        rsrp,
        rsrq,
        serving: true,
      },
    ],
    baseband: [],
  };
}

describe("home-lab signal hold", () => {
  it("keeps a known cell at -103 Clear", () => {
    const place = homeLabPlace();
    const result = scoreHomeScan(servingScan(143653919, -103, -7), place, null, {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "clear");
  });

  it("holds one odd reading on the known cell", () => {
    const place = homeLabPlace();
    const result = scoreHomeScan(servingScan(143653919, -103, -8), place, null, {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "hold");
    assert.notEqual(result.assessment?.level, "clear");
    assert.match(result.assessment?.reason ?? "", /RSRQ -8 dB sits outside the learned range of -7 to -6 dB/);
    assert.match(result.assessment?.reason ?? "", /one odd poll on the known cell, not a new cell/);
  });

  it("explains a weak RSRP hold on the known cell", () => {
    const place = homeLabPlace();
    const result = scoreHomeScan(servingScan(143653919, -107, -7), place, null, {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "hold");
    assert.match(result.assessment?.reason ?? "", /RSRP -107 dBm sits outside the learned range of -105 to -101 dBm/);
    assert.match(result.assessment?.reason ?? "", /one odd poll on the known cell, not a new cell/);
    assert.equal(
      knownCellHoldReason(place.baseline, result.assessment!.serving!, "odd"),
      result.assessment?.reason,
    );
  });

  it("holds one strong reading on the known cell", () => {
    const place = homeLabPlace();
    const result = scoreHomeScan(servingScan(143653919, -80, -7), place, null, {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "hold");
    assert.equal(result.assessment?.findings.length, 0);
  });

  it("keeps a new cell New on the first poll", () => {
    const place = homeLabPlace();
    const previous = servingScan(143653919, -103, -7);
    const result = scoreHomeScan(servingScan(143653929, -100, -7), place, previous, {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(result.scored, true);
    assert.equal(result.assessment?.level, "new");
    assert.notEqual(result.assessment?.level, "clear");
  });

  it("does not call an unmatched scan Clear or learn it into the home baseline", () => {
    const place = homeLabPlace();
    const before = place.baseline.snapshotCount;
    const result = scoreHomeScan(scenarioSnapshot("away", 1), place, servingScan(143653919, -103, -7), {
      cellIds: [],
      siteIds: [],
    });
    assert.equal(result.scored, true);
    assert.notEqual(result.assessment?.level, "clear");
    assert.equal(result.baseline.snapshotCount, before);
  });

  it("raises Drift only after a later strong poll on the known cell", () => {
    const place = homeLabPlace();
    const firstScan = servingScan(143653919, -80, -7);
    const first = scoreHomeScan(firstScan, place, null, { cellIds: [], siteIds: [] });
    assert.equal(first.assessment?.level, "hold");
    assert.equal(first.assessment?.findings.length, 0);

    const second = scoreHomeScan(
      { ...firstScan, id: "scan-143653919--80-later" },
      { ...place, hold: first.hold, baseline: first.baseline },
      firstScan,
      { cellIds: [], siteIds: [] },
    );
    assert.equal(second.scored, true);
    assert.equal(second.assessment?.level, "drift");
    assert.ok(second.assessment?.findings.some((item) => item.code === "drift"));
  });

  it("raises Spoof after hold when a known cell changes tracking area", () => {
    const place = homeLabPlace();
    const firstScan = servingScan(143653919, -103, -7, 12366);
    const first = scoreHomeScan(firstScan, place, null, { cellIds: [], siteIds: [] });
    assert.equal(first.assessment?.level, "hold");
    assert.notEqual(first.assessment?.level, "spoof");
    assert.equal(first.assessment?.findings.length, 0);

    const second = scoreHomeScan(
      { ...firstScan, id: "scan-143653919-tac-later" },
      { ...place, hold: first.hold, baseline: first.baseline },
      firstScan,
      { cellIds: [], siteIds: [] },
    );
    assert.equal(second.scored, true);
    assert.equal(second.assessment?.level, "spoof");
    assert.ok(second.assessment?.findings.some((item) => item.code === "spoof"));
  });

  it("raises Spoof after hold when a known cell changes operator", () => {
    const place = homeLabPlace();
    const firstScan = servingScan(143653919, -103, -7);
    firstScan.cells[0] = { ...firstScan.cells[0], mnc: "02" };
    const first = scoreHomeScan(firstScan, place, null, { cellIds: [], siteIds: [] });
    assert.equal(first.assessment?.level, "hold");
    assert.notEqual(first.assessment?.level, "spoof");
    assert.equal(first.assessment?.findings.length, 0);

    const second = scoreHomeScan(
      { ...firstScan, id: "scan-143653919-operator-later" },
      { ...place, hold: first.hold, baseline: first.baseline },
      firstScan,
      { cellIds: [], siteIds: [] },
    );
    assert.equal(second.scored, true);
    assert.equal(second.assessment?.level, "spoof");
    assert.ok(second.assessment?.findings.some((item) => item.code === "spoof"));
  });

  it("keeps a much stronger new cell New on the first poll and Watch after the hold", () => {
    const place = homeLabPlace();
    const previous = servingScan(143653919, -103, -7);
    const firstScan = servingScan(143653929, -80, -7);
    const first = scoreHomeScan(firstScan, place, previous, { cellIds: [], siteIds: [] });
    assert.equal(first.assessment?.level, "new");
    assert.notEqual(first.assessment?.level, "watch");

    const second = scoreHomeScan(
      { ...firstScan, id: "scan-143653929--80-later" },
      { ...place, hold: first.hold, baseline: first.baseline },
      firstScan,
      { cellIds: [], siteIds: [] },
    );
    assert.equal(second.scored, true);
    assert.equal(second.assessment?.level, "watch");
    assert.ok(second.assessment?.findings.some((item) => item.code === "watch"));
  });
});
