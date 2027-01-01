export type Rat = "NR" | "LTE" | "WCDMA" | "GSM";

export type Level = "clear" | "hold" | "new" | "watch" | "drift" | "spoof" | "elevated" | "alert";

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
  source: "sample" | "import" | "phone";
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
  reason?: string;
};

export type CellMemory = {
  seen: number;
  rsrpSum: number;
  rsrpCount: number;
  rsrpMin?: number;
  rsrpMax?: number;
  rsrqMin?: number;
  rsrqMax?: number;
};

export type HoldKind = "drift" | "spoof" | "watch";

export type HoldState = {
  kind: HoldKind;
  key: string;
  polls: number;
};

export type Baseline = {
  snapshotCount: number;
  ready: boolean;
  cells: Record<string, CellMemory>;
  operators: string[];
  servingRsrps: number[];
  neighborCounts: number[];
};

export type FindingReview = "unexplained" | "travel" | "new-local-tower" | "expected";

export type StoredFinding = Finding & {
  capturedAt: string;
  snapshotId: string;
  source: Snapshot["source"];
  review: FindingReview;
  placeName?: string;
};

export type WatchSource = "manual" | "registry";

export type WatchEntry = {
  id: number;
  source: WatchSource;
};

export type WatchlistState = {
  cells: WatchEntry[];
  sites: WatchEntry[];
};

export type Place = {
  id: string;
  name: string;
  baseline: Baseline;
  labLoaded?: boolean;
  hold?: HoldState | null;
};

export type PlaceBook = {
  places: Place[];
  activePlaceId: string;
  travelMode: boolean;
};

export type TimelineScan = {
  snapshot: Snapshot;
  placeId: string;
  placeName: string;
  level: Level;
  findingCodes: string[];
  findingKeys: string[];
};
