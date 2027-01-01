import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { snapshotFromCellEvent, ScanError } from "./phone-scan";
import { basebandFromShannon } from "./shannon";

describe("phone scan mapping", () => {
  it("maps NR, LTE, WCDMA, and GSM cells into one snapshot", () => {
    const snapshot = snapshotFromCellEvent({
      cell_count: 4,
      cell_0: {
        type: "LTE",
        cid: 12034001,
        pci: 101,
        tac: 4102,
        mcc: "505",
        mnc: "01",
        earfcn: 1300,
        rsrp: -93,
        rsrq: -10,
        registered: true,
        timestamp: 1,
      },
      cell_1: {
        type: "NR",
        cid: 910021003,
        pci: 44,
        tac: 4102,
        mcc: "505",
        mnc: "01",
        earfcn: 627264,
        rsrp: -98,
        rsrq: -11,
        registered: false,
        timestamp: 1,
      },
      cell_2: {
        type: "WCDMA",
        cid: 44001,
        pci: 12,
        tac: 401,
        mcc: "505",
        mnc: "01",
        earfcn: 10712,
        rsrp: -85,
        registered: false,
        timestamp: 1,
      },
      cell_3: {
        type: "GSM",
        cid: 22001,
        tac: 401,
        mcc: "505",
        mnc: "01",
        earfcn: 70,
        rsrp: -80,
        registered: false,
        timestamp: 1,
      },
    });

    assert.equal(snapshot.source, "phone");
    assert.equal(snapshot.cells.length, 4);
    assert.deepEqual(
      snapshot.cells.map((cell) => cell.rat),
      ["LTE", "NR", "WCDMA", "GSM"],
    );
    assert.equal(snapshot.cells[0]?.serving, true);
    assert.equal(snapshot.baseband.length, 0);
  });

  it("refuses an empty or permission-failed scan", () => {
    assert.throws(
      () => snapshotFromCellEvent({ cell_count: 0, error: "Cell reads need location and phone permission." }),
      ScanError,
    );
  });

  it("keeps Shannon notes without a raw log line", () => {
    const event = basebandFromShannon({
      kind: "identity-request",
      detail: "The baseband reported an identity request.",
      raw_line: "should-not-be-stored",
    });
    assert.deepEqual(event, {
      kind: "identity-request",
      detail: "The baseband reported an identity request.",
    });
    assert.equal(JSON.stringify(event).includes("raw_line"), false);
  });
});
