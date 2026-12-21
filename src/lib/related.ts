export type RelatedProject = {
  name: string;
  role: string;
  href: string;
};

export const RELATED_PROJECTS: RelatedProject[] = [
  {
    name: "Canary for GrapheneOS",
    role: "The on-device monitor. It reads the phone’s cell list, and on Pixel hardware it can also read Shannon baseband logs.",
    href: "https://github.com/JulianBurns85/canary",
  },
  {
    name: "CASTNET",
    role: "A network of phones and a Raspberry Pi. Nodes report detections, and a map shows what several nodes saw.",
    href: "https://github.com/JulianBurns85/CASTNET",
  },
  {
    name: "CASTNET registry",
    role: "A public list of cell identities. A match here is a reason to look, and it is the reporter’s claim, not a finding this console has rechecked.",
    href: "https://github.com/JulianBurns85/castnet-registry",
  },
  {
    name: "Rayhunter threat analyzer",
    role: "Forensic review of Rayhunter captures after the fact: protocol logs, timing, and a written report.",
    href: "https://github.com/JulianBurns85/rayhunter-threat-analyzer",
  },
  {
    name: "Rayhunter",
    role: "A fork of the EFF hotspot detector. It records the captures the analyzer reads.",
    href: "https://github.com/JulianBurns85/rayhunter",
  },
];

export const REGISTRY_URL =
  "https://raw.githubusercontent.com/JulianBurns85/castnet-registry/main/castnet_global_registry.yaml";

export type RegistryCell = {
  cid: number;
  tac: number;
  mcc: string;
  mnc: string;
  carrier: string;
  region: string;
  confidence: string;
};

/** Snapshot of the public registry as of May 2026, used when GitHub cannot be reached. */
export const REGISTRY_SNAPSHOT: RegistryCell[] = [
  { cid: 137713195, tac: 12385, mcc: "505", mnc: "01", carrier: "Telstra AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 137713175, tac: 12385, mcc: "505", mnc: "01", carrier: "Telstra AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 137713165, tac: 12385, mcc: "505", mnc: "01", carrier: "Telstra AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 137713155, tac: 12385, mcc: "505", mnc: "01", carrier: "Telstra AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 135836191, tac: 12385, mcc: "505", mnc: "01", carrier: "Telstra AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 135836171, tac: 12385, mcc: "505", mnc: "01", carrier: "Telstra AU", region: "Casey Fields area, Victoria", confidence: "HIGH" },
  { cid: 8409357, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 8409367, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 8409387, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 8409397, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "MEDIUM" },
  { cid: 8666381, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 8666391, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
  { cid: 8666411, tac: 30336, mcc: "505", mnc: "03", carrier: "Vodafone AU", region: "Cranbourne East, Victoria", confidence: "HIGH" },
];

function unquote(value: string): string {
  return value.trim().replace(/^["']|["']$/g, "");
}

export function parseRegistryYaml(text: string): RegistryCell[] {
  const entries: RegistryCell[] = [];
  let current: Partial<RegistryCell> | null = null;

  const flush = () => {
    if (
      current &&
      Number.isInteger(current.cid) &&
      Number.isInteger(current.tac) &&
      current.mcc &&
      current.mnc &&
      current.carrier &&
      current.region &&
      current.confidence
    ) {
      entries.push(current as RegistryCell);
    }
    current = null;
  };

  for (const line of text.split(/\r?\n/)) {
    const cidLine = line.match(/^\s*-\s*cid:\s*(.*)$/);
    if (cidLine) {
      flush();
      const cid = Number(unquote(cidLine[1] ?? ""));
      current = Number.isInteger(cid) ? { cid } : null;
      continue;
    }
    if (!current || line.trim().startsWith("#")) continue;
    const match = line.match(/^\s+([a-z_]+):\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    const value = unquote(match[2] ?? "");
    if (!value) continue;
    if (key === "tac") current.tac = Number(value);
    if (key === "mcc") current.mcc = value;
    if (key === "mnc") current.mnc = value;
    if (key === "carrier") current.carrier = value;
    if (key === "region") current.region = value;
    if (key === "confidence") current.confidence = value;
  }

  flush();
  return entries;
}

export async function loadRegistry(): Promise<{ cells: RegistryCell[]; source: "live" | "snapshot" }> {
  try {
    const response = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error("registry unavailable");
    const cells = parseRegistryYaml(await response.text());
    if (cells.length === 0) throw new Error("registry empty");
    return { cells, source: "live" };
  } catch {
    return { cells: REGISTRY_SNAPSHOT, source: "snapshot" };
  }
}
