import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { parseObservationImport } from "../src/lib/engine/parse";
import { snapshotFromTelephonyDump } from "./dumpsys";

describe("read-only dumpsys parser", () => {
  it("turns a telephony registry fixture into a Canary snapshot", async () => {
    const dump = await readFile(new URL("./fixtures/telephony-registry.txt", import.meta.url), "utf8");
    const snapshot = snapshotFromTelephonyDump(dump, "2026-12-21T02:00:00.000Z");
    assert.equal(snapshot.source, "phone");
    assert.equal(snapshot.cells.length, 3);
    assert.equal(snapshot.cells.filter((cell) => cell.serving).length, 1);
    assert.equal(snapshot.cells[0]?.cellId, 91001001);
    assert.equal(snapshot.cells[0]?.area, 1001);
    assert.equal(snapshot.cells[2]?.rat, "NR");
    const imported = parseObservationImport(JSON.stringify({ source: "phone", snapshots: [snapshot] }));
    assert.equal(imported[0]?.source, "phone");
    assert.equal(imported[0]?.cells[0]?.serving, true);
  });

  it("refuses a dump with no serving cell", () => {
    assert.throws(
      () =>
        snapshotFromTelephonyDump(
          "CellInfoLte:{mRegistered=NO CellIdentityLte:{ mMcc=001 mMnc=01 mCi=91001002 mTac=1001 }}",
        ),
      /serving cell/,
    );
  });
});
