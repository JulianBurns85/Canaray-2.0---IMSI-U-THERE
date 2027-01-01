import type { Cell, Snapshot } from "./engine/types";

export type ScenarioId = "home" | "walk" | "strong-cell" | "downgrade" | "away";

export const SCENARIOS: {
  id: ScenarioId;
  name: string;
  summary: string;
}[] = [
  {
    id: "home",
    name: "Home lab",
    summary: "Sample LTE cells for the home lab baseline. These identities are demonstration data, not towers measured at the lab.",
  },
  {
    id: "walk",
    name: "Short walk",
    summary: "A normal handover onto a neighbour that belongs here.",
  },
  {
    id: "strong-cell",
    name: "New strong cell",
    summary: "An unfamiliar cell takes over, neighbours vanish, and the baseband reports an identity request.",
  },
  {
    id: "downgrade",
    name: "Sudden 2G downgrade",
    summary: "The serving radio falls from LTE to an unfamiliar GSM cell.",
  },
  {
    id: "away",
    name: "Another neighbourhood",
    summary: "Sample cells from a different neighbourhood. Use this with travel mode to learn a second place.",
  },
];

function jitter(base: number, tick: number, salt: number): number {
  return base + ((tick + salt) % 3) - 1;
}

function lte(
  cellId: number,
  pci: number,
  rsrp: number,
  serving: boolean,
  tick: number,
): Cell {
  return {
    rat: "LTE",
    mcc: "505",
    mnc: "01",
    area: 4102,
    cellId,
    pci,
    channel: 1300,
    rsrp: jitter(rsrp, tick, pci),
    rsrq: jitter(-10, tick, pci),
    serving,
  };
}

function snapshot(
  scenario: ScenarioId,
  tick: number,
  cells: Cell[],
  baseband: Snapshot["baseband"] = [],
): Snapshot {
  const capturedAt = new Date(Date.UTC(2026, 11, 21, 1, 0, tick)).toISOString();
  return {
    id: `${scenario}-${tick}`,
    capturedAt,
    source: "sample",
    cells,
    baseband,
  };
}

export function scenarioSnapshot(scenario: ScenarioId, tick: number): Snapshot {
  if (scenario === "walk") {
    const onNeighbour = tick % 8 >= 4;
    return snapshot("walk", tick, [
      lte(12034001, 101, onNeighbour ? -101 : -91, !onNeighbour, tick),
      lte(12034002, 102, onNeighbour ? -90 : -100, onNeighbour, tick),
      lte(12034501, 210, -106, false, tick),
    ]);
  }

  if (scenario === "strong-cell") {
    return snapshot(
      "strong-cell",
      tick,
      [
        {
          rat: "LTE",
          mcc: "505",
          mnc: "01",
          area: 4102,
          cellId: 88001001,
          pci: 17,
          channel: 1300,
          rsrp: jitter(-67, tick, 1),
          rsrq: -6,
          serving: true,
        },
      ],
      [
        {
          kind: "identity-request",
          detail: "Sample baseband event: identity request while a serving cell was present.",
        },
      ],
    );
  }

  if (scenario === "away") {
    return snapshot("away", tick, [
      {
        rat: "LTE",
        mcc: "505",
        mnc: "01",
        area: 8801,
        cellId: 22001001,
        pci: 301,
        channel: 2450,
        rsrp: jitter(-90, tick, 1),
        rsrq: -10,
        serving: true,
      },
      {
        rat: "LTE",
        mcc: "505",
        mnc: "01",
        area: 8801,
        cellId: 22001002,
        pci: 302,
        channel: 2450,
        rsrp: jitter(-99, tick, 2),
        rsrq: -11,
        serving: false,
      },
      {
        rat: "LTE",
        mcc: "505",
        mnc: "01",
        area: 8801,
        cellId: 22001501,
        pci: 318,
        channel: 2450,
        rsrp: jitter(-104, tick, 3),
        rsrq: -12,
        serving: false,
      },
    ]);
  }

  if (scenario === "downgrade") {
    return snapshot("downgrade", tick, [
      {
        rat: "GSM",
        mcc: "505",
        mnc: "01",
        area: 4102,
        cellId: 4412,
        channel: 1000,
        rsrp: jitter(-71, tick, 2),
        serving: true,
      },
    ]);
  }

  return snapshot("home", tick, [
    lte(12034001, 101, -92, true, tick),
    lte(12034002, 102, -101, false, tick),
    lte(12034501, 210, -106, false, tick),
    {
      rat: "NR",
      mcc: "505",
      mnc: "01",
      area: 4102,
      cellId: 540021003,
      pci: 44,
      channel: 627264,
      rsrp: jitter(-98, tick, 4),
      rsrq: -11,
      serving: false,
    },
  ]);
}

export const SAMPLE_IMPORT = `{
  "snapshots": [
    {
      "capturedAt": "2026-12-21T12:00:00+11:00",
      "cells": [
        { "rat": "LTE", "mcc": "505", "mnc": "01", "area": 4102, "cellId": 12034001, "pci": 101, "channel": 1300, "rsrp": -93, "rsrq": -10, "serving": true },
        { "rat": "LTE", "mcc": "505", "mnc": "01", "area": 4102, "cellId": 12034002, "pci": 102, "channel": 1300, "rsrp": -102, "rsrq": -12, "serving": false }
      ],
      "baseband": []
    }
  ]
}`;
