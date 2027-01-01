import type { Cell, Rat, Snapshot } from "./engine/types";
import type { CellInfoUpdateEvent, NativeCellInfo } from "../../modules/cell-monitor/src/CellMonitor.types";

const RATS: Rat[] = ["NR", "LTE", "WCDMA", "GSM"];

export class ScanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScanError";
  }
}

function asRat(value: unknown): Rat | null {
  return typeof value === "string" && RATS.includes(value as Rat) ? (value as Rat) : null;
}

function asInt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return Number.isSafeInteger(rounded) ? rounded : undefined;
}

function asMcc(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const mcc = value.trim();
  return /^\d{3}$/.test(mcc) ? mcc : null;
}

function asMnc(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const mnc = value.trim();
  return /^\d{2,3}$/.test(mnc) ? mnc : null;
}

export function parseNativeCell(raw: unknown): Cell | null {
  if (typeof raw !== "object" || raw === null) return null;
  const cell = raw as NativeCellInfo & Record<string, unknown>;
  const rat = asRat(cell.type);
  const mcc = asMcc(cell.mcc);
  const mnc = asMnc(cell.mnc);
  const area = asInt(cell.tac);
  const cellId = asInt(cell.cid);
  if (!rat || !mcc || !mnc || area === undefined || cellId === undefined) return null;
  if (cellId < 0 || area < 0) return null;

  return {
    rat,
    mcc,
    mnc,
    area,
    cellId,
    pci: asInt(cell.pci),
    channel: asInt(cell.earfcn),
    rsrp: asInt(cell.rsrp),
    rsrq: asInt(cell.rsrq),
    serving: cell.registered === true,
  };
}

export function cellsFromEvent(event: CellInfoUpdateEvent | Record<string, unknown>): Cell[] {
  if (Array.isArray(event.cells)) {
    return event.cells.map(parseNativeCell).filter((cell): cell is Cell => cell !== null);
  }
  const count = typeof event.cell_count === "number" ? event.cell_count : 0;
  const cells: Cell[] = [];
  for (let index = 0; index < count; index += 1) {
    const parsed = parseNativeCell(event[`cell_${index}`]);
    if (parsed) cells.push(parsed);
  }
  return cells;
}

export function snapshotFromCellEvent(
  event: CellInfoUpdateEvent | Record<string, unknown>,
  capturedAt = new Date().toISOString(),
): Snapshot {
  if (typeof event.error === "string" && event.error.trim() && cellsFromEvent(event).length === 0) {
    throw new ScanError(event.error);
  }

  const cells = cellsFromEvent(event).slice(0, 32);
  if (cells.length === 0) {
    throw new ScanError("The phone returned no readable cells.");
  }

  const serving = cells.filter((cell) => cell.serving);
  if (serving.length === 0) {
    throw new ScanError("The phone scan contained no registered serving cell.");
  }
  if (serving.length > 1) {
    let kept = false;
    for (const cell of cells) {
      if (!cell.serving) continue;
      if (kept) cell.serving = false;
      kept = true;
    }
  }

  return {
    id: `phone-${capturedAt}`,
    capturedAt,
    source: "phone",
    cells,
    baseband: [],
  };
}
