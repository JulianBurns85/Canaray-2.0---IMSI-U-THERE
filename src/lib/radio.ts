import type { Cell, Rat } from "./engine/types";

type BandRange = {
  rat: Rat;
  band: string;
  name: string;
  from: number;
  to: number;
};

const BANDS: BandRange[] = [
  { rat: "LTE", band: "B1", name: "2100 MHz", from: 0, to: 599 },
  { rat: "LTE", band: "B3", name: "1800 MHz", from: 1200, to: 1949 },
  { rat: "LTE", band: "B5", name: "850 MHz", from: 2400, to: 2649 },
  { rat: "LTE", band: "B7", name: "2600 MHz", from: 2750, to: 3449 },
  { rat: "LTE", band: "B8", name: "900 MHz", from: 3450, to: 3799 },
  { rat: "LTE", band: "B28", name: "700 MHz", from: 9210, to: 9659 },
  { rat: "LTE", band: "B40", name: "2300 MHz", from: 38650, to: 39649 },
  { rat: "NR", band: "n1", name: "2100 MHz", from: 422000, to: 434000 },
  { rat: "NR", band: "n3", name: "1800 MHz", from: 361000, to: 376000 },
  { rat: "NR", band: "n5", name: "850 MHz", from: 173800, to: 178800 },
  { rat: "NR", band: "n7", name: "2600 MHz", from: 524000, to: 538000 },
  { rat: "NR", band: "n28", name: "700 MHz", from: 151600, to: 160600 },
  { rat: "NR", band: "n78", name: "3500 MHz", from: 620000, to: 653333 },
  { rat: "GSM", band: "GSM 900", name: "900 MHz", from: 1, to: 124 },
  { rat: "GSM", band: "GSM 900", name: "900 MHz", from: 975, to: 1023 },
  { rat: "GSM", band: "DCS 1800", name: "1800 MHz", from: 512, to: 885 },
];

export type BandInfo = {
  band: string;
  name: string;
};

export function bandFor(cell: Pick<Cell, "rat" | "channel">): BandInfo | null {
  if (cell.channel === undefined) return null;
  const match = BANDS.find(
    (band) => band.rat === cell.rat && cell.channel! >= band.from && cell.channel! <= band.to,
  );
  return match ? { band: match.band, name: match.name } : null;
}

export function bandLabel(cell: Pick<Cell, "rat" | "channel">): string {
  const info = bandFor(cell);
  if (!info) return cell.channel === undefined ? "—" : `Channel ${cell.channel}`;
  return `${info.band} · ${info.name}`;
}

export type SignalQuality = "Excellent" | "Good" | "Fair" | "Poor" | "Very poor";

export function signalQuality(rsrp: number | undefined): SignalQuality | null {
  if (rsrp === undefined) return null;
  if (rsrp >= -80) return "Excellent";
  if (rsrp >= -90) return "Good";
  if (rsrp >= -100) return "Fair";
  if (rsrp >= -110) return "Poor";
  return "Very poor";
}

export function signalPercent(rsrp: number | undefined): number {
  if (rsrp === undefined) return 0;
  return Math.max(4, Math.min(100, ((rsrp + 120) / 60) * 100));
}

export function cellLabel(cell: Cell): string {
  return `${cell.rat} ${cell.cellId}`;
}
