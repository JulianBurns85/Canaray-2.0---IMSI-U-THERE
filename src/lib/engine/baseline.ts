import type { Baseline, Cell, Snapshot } from "./types";

export const BASELINE_READY_AFTER = 4;
export const KNOWN_AFTER_SEEN = 3;

export function cellKey(cell: Cell): string {
  return `${cell.rat}:${cell.mcc}:${cell.mnc}:${cell.area}:${cell.cellId}`;
}

export function operatorKey(cell: Cell): string {
  return `${cell.mcc}-${cell.mnc}`;
}

export function lteSiteId(cellId: number): number {
  return Math.floor(cellId / 256);
}

export function emptyBaseline(): Baseline {
  return {
    snapshotCount: 0,
    ready: false,
    cells: {},
    operators: [],
    servingRsrps: [],
    neighborCounts: [],
  };
}

export function isKnownCell(baseline: Baseline, cell: Cell): boolean {
  const memory = baseline.cells[cellKey(cell)];
  return Boolean(memory && memory.seen >= KNOWN_AFTER_SEEN);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export function typicalNeighborCount(baseline: Baseline): number {
  return median(baseline.neighborCounts) ?? 0;
}

export function medianServingRsrp(baseline: Baseline): number | null {
  return median(baseline.servingRsrps);
}

export function signalInsideRange(baseline: Baseline, cell: Cell): boolean {
  const memory = baseline.cells[cellKey(cell)];
  if (!memory) return false;
  if (cell.rsrp !== undefined) {
    if (memory.rsrpMin === undefined || memory.rsrpMax === undefined) return false;
    if (cell.rsrp < memory.rsrpMin || cell.rsrp > memory.rsrpMax) return false;
  }
  if (cell.rsrq !== undefined) {
    if (memory.rsrqMin === undefined || memory.rsrqMax === undefined) return false;
    if (cell.rsrq < memory.rsrqMin || cell.rsrq > memory.rsrqMax) return false;
  }
  return cell.rsrp !== undefined || cell.rsrq !== undefined;
}

export function rsrpFarAboveHistory(baseline: Baseline, cell: Cell): boolean {
  const memory = baseline.cells[cellKey(cell)];
  if (!memory || memory.rsrpMax === undefined || cell.rsrp === undefined) return false;
  return cell.rsrp >= memory.rsrpMax + 12;
}

export function knownCellKeyByIdentity(baseline: Baseline, cell: Cell): string | null {
  for (const [key, memory] of Object.entries(baseline.cells)) {
    if (memory.seen < KNOWN_AFTER_SEEN) continue;
    const parts = key.split(":");
    const rat = parts[0];
    const cellId = Number(parts[parts.length - 1]);
    if (rat === cell.rat && cellId === cell.cellId) return key;
  }
  return null;
}

export function learnedRsrp(baseline: Baseline, cell: Cell): number | null {
  const memory = baseline.cells[cellKey(cell)];
  if (!memory || memory.rsrpCount === 0) return null;
  return memory.rsrpSum / memory.rsrpCount;
}

export function learn(baseline: Baseline, snapshot: Snapshot): Baseline {
  const cells = { ...baseline.cells };
  for (const cell of snapshot.cells) {
    const key = cellKey(cell);
    const previous = cells[key] ?? { seen: 0, rsrpSum: 0, rsrpCount: 0 };
    cells[key] = {
      seen: previous.seen + 1,
      rsrpSum: previous.rsrpSum + (cell.rsrp ?? 0),
      rsrpCount: previous.rsrpCount + (cell.rsrp === undefined ? 0 : 1),
      rsrpMin: cell.rsrp === undefined ? previous.rsrpMin : Math.min(previous.rsrpMin ?? cell.rsrp, cell.rsrp),
      rsrpMax: cell.rsrp === undefined ? previous.rsrpMax : Math.max(previous.rsrpMax ?? cell.rsrp, cell.rsrp),
      rsrqMin: cell.rsrq === undefined ? previous.rsrqMin : Math.min(previous.rsrqMin ?? cell.rsrq, cell.rsrq),
      rsrqMax: cell.rsrq === undefined ? previous.rsrqMax : Math.max(previous.rsrqMax ?? cell.rsrq, cell.rsrq),
    };
  }

  const serving = snapshot.cells.find((cell) => cell.serving);
  const operators = new Set(baseline.operators);
  if (serving) operators.add(operatorKey(serving));

  const servingRsrps = [...baseline.servingRsrps];
  if (serving?.rsrp !== undefined) servingRsrps.push(serving.rsrp);

  const neighborCounts = [
    ...baseline.neighborCounts,
    snapshot.cells.filter((cell) => !cell.serving).length,
  ];

  const snapshotCount = baseline.snapshotCount + 1;
  return {
    snapshotCount,
    ready: snapshotCount >= BASELINE_READY_AFTER,
    cells,
    operators: [...operators],
    servingRsrps: servingRsrps.slice(-40),
    neighborCounts: neighborCounts.slice(-40),
  };
}
