/** Raw cell info emitted by Tier 1 (CellInfoService.kt) */
export interface NativeCellInfo {
  type: "LTE" | "NR" | "WCDMA" | "GSM";
  cid: number;
  pci?: number;
  tac: number;
  mcc: string;
  mnc: string;
  earfcn?: number;
  rsrp?: number;
  rsrq?: number;
  registered: boolean;
  timestamp: number;
}

export interface CellInfoUpdateEvent {
  cells?: NativeCellInfo[];
  cell_count?: number;
  error?: string;
  [key: string]: unknown;
}

/** Shannon note emitted by Tier 2. Raw log lines are not included. */
export interface NativeShannonEvent {
  kind: "identity-request" | "cipher-downgrade" | "null-cipher" | "note";
  detail: string;
  timestamp: number;
  tier: 2;
}

export type CellMonitorEventMap = {
  onCellInfoUpdate: CellInfoUpdateEvent;
  onShannonEvent: NativeShannonEvent;
  onCallStateChange: CallStateEvent;
};

export interface CallStateEvent {
  call_state: number;
  state: number;
  timestamp: number;
}
