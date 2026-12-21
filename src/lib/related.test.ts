import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRegistryYaml, REGISTRY_SNAPSHOT } from "./related";

describe("castnet registry parser", () => {
  it("reads one cell entry and ignores comments", () => {
    const cells = parseRegistryYaml(`
# comment
confirmed_rogue_cids:
  - cid: 137713195
    tac: 12385
    mcc: 505
    mnc: "01"
    carrier: "Telstra AU"
    region: "Cranbourne East, Victoria"
    confidence: "HIGH"
    notes: "do not keep this"
`);
    assert.equal(cells.length, 1);
    assert.deepEqual(cells[0], {
      cid: 137713195,
      tac: 12385,
      mcc: "505",
      mnc: "01",
      carrier: "Telstra AU",
      region: "Cranbourne East, Victoria",
      confidence: "HIGH",
    });
  });

  it("keeps a local snapshot of the public list", () => {
    assert.equal(REGISTRY_SNAPSHOT.length, 13);
    assert.ok(REGISTRY_SNAPSHOT.every((cell) => Number.isInteger(cell.cid)));
  });
});
