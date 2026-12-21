import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bandFor, signalQuality } from "./radio";

describe("radio labels", () => {
  it("maps the sample LTE channel to band 3", () => {
    assert.deepEqual(bandFor({ rat: "LTE", channel: 1300 }), {
      band: "B3",
      name: "1800 MHz",
    });
  });

  it("maps the sample NR channel to n78", () => {
    assert.deepEqual(bandFor({ rat: "NR", channel: 627264 }), {
      band: "n78",
      name: "3500 MHz",
    });
  });

  it("labels a strong serving signal as excellent", () => {
    assert.equal(signalQuality(-67), "Excellent");
    assert.equal(signalQuality(-92), "Fair");
  });
});
