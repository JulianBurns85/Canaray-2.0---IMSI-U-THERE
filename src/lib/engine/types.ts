export type Rat = "NR" | "LTE" | "WCDMA" | "GSM";

export type Level = "clear" | "watch" | "elevated" | "alert";

export type Cell = {
  rat: Rat;
  mcc: string;
  mnc: string;
  area: number;
  cellId: number;
  pci?: number;
  channel?: number;
  rsrp?: number;
  rsrq?: number;
  serving: boolean;
};

export type BasebandKind =
  | "identity-request"
  | "cipher-downgrade"
  | "null-cipher"
  | "note";

export type BasebandEvent = {
  kind: BasebandKind;
  detail: string;
};

export type Snapshot = {
  id: string;
  capturedAt: string;
  source: "sample" | "import";
  cells: Cell[];
  baseband: BasebandEvent[];
};

export type Watchlist = {
  cellIds: number[];
  siteIds: number[];
};

export type Finding = {
  id: string;
  code: string;
  level: Exclude<Level, "clear">;
  title: string;
  detail: string;
  evidence: string[];
  cellKey?: string;
};

export type Assessment = {
  level: Level;
  findings: Finding[];
  serving: Cell | null;
};

export type CellMemory = {
  seen: number;
  rsrpSum: number;
  rsrpCount: number;
};

export type Baseline = {
  snapshotCount: number;
  ready: boolean;
  cells: Record<string, CellMemory>;
  operators: string[];
  servingRsrps: number[];
  neighborCounts: number[];
};

export type StoredFinding = Finding & {
  capturedAt: string;
  snapshotId: string;
  source: Snapshot["source"];
};
