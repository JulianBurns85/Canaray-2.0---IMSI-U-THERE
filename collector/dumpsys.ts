import type { Cell, Rat, Snapshot } from "../src/lib/engine/types";

const UNAVAILABLE = 2147483647;

export class CollectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CollectError";
  }
}

function field(block: string, name: string): string | null {
  const match = block.match(new RegExp(`\\b${name}\\s*=\\s*([^\\s,}]+)`));
  if (!match) return null;
  const value = match[1].replace(/^"|"$/g, "");
  if (!value || value === "null" || value === String(UNAVAILABLE)) return null;
  return value;
}

function intField(block: string, names: string[]): number | undefined {
  for (const name of names) {
    const raw = field(block, name);
    if (raw === null) continue;
    const value = Number(raw);
    if (Number.isInteger(value) && value !== UNAVAILABLE) return value;
  }
  return undefined;
}

function mccMnc(block: string): { mcc: string; mnc: string } | null {
  const mccRaw = field(block, "mMcc") ?? field(block, "mMccStr");
  const mncRaw = field(block, "mMnc") ?? field(block, "mMncStr");
  if (!mccRaw || !mncRaw) return null;
  const mcc = mccRaw.padStart(3, "0");
  const mnc = mncRaw.length === 1 ? mncRaw.padStart(2, "0") : mncRaw;
  if (!/^\d{3}$/.test(mcc) || !/^\d{2,3}$/.test(mnc)) return null;
  return { mcc, mnc };
}

function ratOf(kind: string): Rat | null {
  if (kind === "Nr") return "NR";
  if (kind === "Lte") return "LTE";
  if (kind === "Wcdma") return "WCDMA";
  if (kind === "Gsm") return "GSM";
  return null;
}

function parseCell(kind: string, block: string): Cell | null {
  const rat = ratOf(kind);
  const operator = mccMnc(block);
  if (!rat || !operator) return null;

  const area =
    rat === "GSM" || rat === "WCDMA"
      ? intField(block, ["mLac", "mTac"])
      : intField(block, ["mTac", "mLac"]);
  const cellId =
    rat === "NR"
      ? intField(block, ["mNci", "mCi"])
      : rat === "LTE"
        ? intField(block, ["mCi", "mNci"])
        : intField(block, ["mCid", "mCi"]);
  if (area === undefined || cellId === undefined) return null;

  const registered = /\bmRegistered\s*=\s*(YES|true)\b/i.test(block);
  const pci = intField(block, ["mPci", "mPsc"]);
  const channel = intField(block, ["mEarfcn", "mNrArfcn", "mUarfcn", "mArfcn"]);
  const rsrp = intField(block, ["ssRsrp", "csiRsrp", "rsrp", "dbm", "rscp"]);
  const rsrq = intField(block, ["ssRsrq", "csiRsrq", "rsrq"]);

  return {
    rat,
    mcc: operator.mcc,
    mnc: operator.mnc,
    area,
    cellId,
    pci,
    channel,
    rsrp,
    rsrq,
    serving: registered,
  };
}

function cellBlocks(dump: string): { kind: string; block: string }[] {
  const starts = [...dump.matchAll(/CellInfo(Lte|Nr|Wcdma|Gsm)\s*:\s*\{/gi)];
  return starts.map((match, index) => {
    const start = match.index ?? 0;
    const end = index + 1 < starts.length ? (starts[index + 1].index ?? dump.length) : dump.length;
    return { kind: match[1][0].toUpperCase() + match[1].slice(1).toLowerCase(), block: dump.slice(start, end) };
  });
}

export function snapshotFromTelephonyDump(dump: string, capturedAt = new Date().toISOString()): Snapshot {
  if (/Permission Denial|SecurityException/i.test(dump)) {
    throw new CollectError("The phone refused a read of its cell list.");
  }

  const cells = cellBlocks(dump)
    .map(({ kind, block }) => parseCell(kind, block))
    .filter((cell): cell is Cell => cell !== null);

  if (cells.length === 0) {
    throw new CollectError("The phone dump contained no readable cell identities.");
  }

  const serving = cells.filter((cell) => cell.serving);
  if (serving.length === 0) {
    throw new CollectError("The phone dump contained no registered serving cell.");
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
    cells: cells.slice(0, 32),
    baseband: [],
  };
}
