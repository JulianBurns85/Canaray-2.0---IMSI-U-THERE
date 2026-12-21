import type { BasebandEvent, BasebandKind, Cell, Rat, Snapshot } from "./types";

const RATS: Rat[] = ["NR", "LTE", "WCDMA", "GSM"];
const KINDS: BasebandKind[] = [
  "identity-request",
  "cipher-downgrade",
  "null-cipher",
  "note",
];

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ImportError(`${field} must be a non-empty string.`);
  }
  return value.trim();
}

function asInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new ImportError(`${field} must be an integer.`);
  }
  return value;
}

function asOptionalNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ImportError(`${field} must be a number.`);
  }
  return value;
}

function parseCell(value: unknown, index: number): Cell {
  if (!isRecord(value)) {
    throw new ImportError(`Cell ${index + 1} must be an object.`);
  }
  const rat = asString(value.rat, `cells[${index}].rat`);
  if (!RATS.includes(rat as Rat)) {
    throw new ImportError(`cells[${index}].rat must be NR, LTE, WCDMA, or GSM.`);
  }
  const mcc = asString(value.mcc, `cells[${index}].mcc`);
  const mnc = asString(value.mnc, `cells[${index}].mnc`);
  if (!/^\d{3}$/.test(mcc) || !/^\d{2,3}$/.test(mnc)) {
    throw new ImportError(`cells[${index}] needs a 3-digit MCC and a 2- or 3-digit MNC.`);
  }

  return {
    rat: rat as Rat,
    mcc,
    mnc,
    area: asInt(value.area, `cells[${index}].area`),
    cellId: asInt(value.cellId, `cells[${index}].cellId`),
    pci: asOptionalNumber(value.pci, `cells[${index}].pci`),
    channel: asOptionalNumber(value.channel, `cells[${index}].channel`),
    rsrp: asOptionalNumber(value.rsrp, `cells[${index}].rsrp`),
    rsrq: asOptionalNumber(value.rsrq, `cells[${index}].rsrq`),
    serving: value.serving === true,
  };
}

function parseBaseband(value: unknown, index: number): BasebandEvent {
  if (!isRecord(value)) {
    throw new ImportError(`Baseband event ${index + 1} must be an object.`);
  }
  const kind = asString(value.kind, `baseband[${index}].kind`);
  if (!KINDS.includes(kind as BasebandKind)) {
    throw new ImportError(
      `baseband[${index}].kind must be identity-request, cipher-downgrade, null-cipher, or note.`,
    );
  }
  return {
    kind: kind as BasebandKind,
    detail:
      typeof value.detail === "string" && value.detail.trim()
        ? value.detail.trim()
        : kind,
  };
}

function parseSnapshot(value: unknown, index: number): Snapshot {
  if (!isRecord(value)) {
    throw new ImportError(`Snapshot ${index + 1} must be an object.`);
  }
  if (!Array.isArray(value.cells) || value.cells.length === 0) {
    throw new ImportError(`Snapshot ${index + 1} needs at least one cell.`);
  }
  if (value.cells.length > 32) {
    throw new ImportError(`Snapshot ${index + 1} has more than 32 cells.`);
  }

  const cells = value.cells.map((cell, cellIndex) => parseCell(cell, cellIndex));
  if (!cells.some((cell) => cell.serving)) {
    throw new ImportError(`Snapshot ${index + 1} needs one serving cell.`);
  }
  if (cells.filter((cell) => cell.serving).length > 1) {
    throw new ImportError(`Snapshot ${index + 1} has more than one serving cell.`);
  }

  const basebandRaw = value.baseband ?? [];
  if (!Array.isArray(basebandRaw)) {
    throw new ImportError(`Snapshot ${index + 1} baseband must be a list.`);
  }
  if (basebandRaw.length > 20) {
    throw new ImportError(`Snapshot ${index + 1} has more than 20 baseband events.`);
  }

  const capturedAt =
    typeof value.capturedAt === "string" && value.capturedAt.trim()
      ? value.capturedAt.trim()
      : new Date().toISOString();

  return {
    id:
      typeof value.id === "string" && value.id.trim()
        ? value.id.trim()
        : `import-${index + 1}-${capturedAt}`,
    capturedAt,
    source: value.source === "phone" ? "phone" : "import",
    cells,
    baseband: basebandRaw.map((event, eventIndex) => parseBaseband(event, eventIndex)),
  };
}

export function parseObservationImport(raw: string): Snapshot[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ImportError("That text is not valid JSON.");
  }

  const snapshots = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.snapshots)
      ? parsed.snapshots
      : isRecord(parsed) && Array.isArray(parsed.cells)
        ? [parsed]
        : null;

  if (!snapshots) {
    throw new ImportError(
      "Provide one snapshot, a list of snapshots, or an object with a snapshots list.",
    );
  }
  if (snapshots.length === 0) {
    throw new ImportError("The import contains no snapshots.");
  }
  if (snapshots.length > 200) {
    throw new ImportError("Import at most 200 snapshots at a time.");
  }

  return snapshots.map((snapshot, index) => parseSnapshot(snapshot, index));
}
