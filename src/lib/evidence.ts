import { cellKey } from "./engine/baseline";
import type { StoredFinding, TimelineScan } from "./engine/types";

const CASE_TIME_ZONE = "Australia/Sydney";

export function formatCaseTimestamp(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : "";

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: CASE_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const millis = String(date.getMilliseconds()).padStart(3, "0");
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${millis}${sydneyOffset(date)}`;
}

function sydneyOffset(date: Date): string {
  const zone =
    new Intl.DateTimeFormat("en-US", {
      timeZone: CASE_TIME_ZONE,
      timeZoneName: "shortOffset",
    })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT+11";
  const match = zone.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  if (!match) return "+11:00";
  return `${match[1]}${match[2].padStart(2, "0")}:${match[3] ?? "00"}`;
}

function servingKey(scan: TimelineScan): string | null {
  const serving = scan.snapshot.cells.find((cell) => cell.serving);
  return serving ? cellKey(serving) : null;
}

export function timeEvidence(timeline: TimelineScan[], finding: StoredFinding): string[] {
  const key = finding.cellKey;
  if (!key) return ["This finding has no cell identity to follow over time."];

  const flags = timeline.map((scan) => servingKey(scan) === key);
  const episodes: { start: number; end: number }[] = [];
  let start: number | null = null;
  flags.forEach((serving, index) => {
    if (serving && start === null) start = index;
    if ((!serving || index === flags.length - 1) && start !== null) {
      const end = serving && index === flags.length - 1 ? index : index - 1;
      episodes.push({ start, end });
      start = null;
    }
  });

  const findingIndex = timeline.findIndex((scan) => matchesScan(scan, finding.snapshotId));
  const episode =
    episodes.find((item) => findingIndex >= item.start && findingIndex <= item.end) ??
    episodes[episodes.length - 1];

  const lines: string[] = [];
  if (!episode) {
    lines.push("This cell was not the serving cell in the saved scans.");
  } else {
    const scans = episode.end - episode.start + 1;
    const first = timeline[episode.start]?.snapshot.capturedAt;
    const last = timeline[episode.end]?.snapshot.capturedAt;
    lines.push(`Stayed as the serving cell for ${scans} saved scan${scans === 1 ? "" : "s"}.`);
    if (first && last) {
      lines.push(`Serving from ${formatCaseTimestamp(first)} to ${formatCaseTimestamp(last)}.`);
    }
  }

  lines.push(
    episodes.length <= 1
      ? "This cell has not returned as the serving cell after leaving."
      : `This cell returned as the serving cell. Separate visits: ${episodes.length}.`,
  );

  const repeats = timeline.filter(
    (scan) => scan.findingCodes.includes(finding.code) && scan.findingKeys.includes(key),
  ).length;
  lines.push(
    repeats <= 1
      ? "This change has been recorded once."
      : `The same change was recorded on ${repeats} saved scans.`,
  );
  return lines;
}

function matchesScan(scan: TimelineScan, snapshotId: string): boolean {
  return scan.snapshot.id === snapshotId || snapshotId === `${scan.snapshot.id}-watch`;
}

export function scansAround(timeline: TimelineScan[], snapshotId: string, radius = 3): TimelineScan[] {
  const index = timeline.findIndex((scan) => matchesScan(scan, snapshotId));
  if (index < 0) return [];
  return timeline.slice(Math.max(0, index - radius), index + radius + 1);
}

export function caseFile(
  finding: StoredFinding,
  timeline: TimelineScan[],
): {
  exportedAt: string;
  finding: StoredFinding;
  timeEvidence: string[];
  scans: TimelineScan[];
} {
  return {
    exportedAt: formatCaseTimestamp(new Date()),
    finding: {
      ...finding,
      capturedAt: formatCaseTimestamp(finding.capturedAt),
    },
    timeEvidence: timeEvidence(timeline, finding),
    scans: scansAround(timeline, finding.snapshotId).map((scan) => ({
      ...scan,
      snapshot: {
        ...scan.snapshot,
        capturedAt: formatCaseTimestamp(scan.snapshot.capturedAt),
      },
    })),
  };
}

export type SignalSample = {
  at: string;
  rsrp: number;
  cellId: number;
  handover: boolean;
};

export type Handover = {
  at: string;
  from: string;
  to: string;
};

export function chartFromTimeline(timeline: TimelineScan[]): {
  samples: SignalSample[];
  handovers: Handover[];
} {
  const samples: SignalSample[] = [];
  const handovers: Handover[] = [];
  let previous: { key: string; label: string } | null = null;

  for (const scan of timeline) {
    const serving = scan.snapshot.cells.find((cell) => cell.serving);
    if (!serving) continue;
    const key = cellKey(serving);
    const handover = previous !== null && previous.key !== key;
    if (serving.rsrp !== undefined) {
      samples.push({
        at: scan.snapshot.capturedAt,
        rsrp: serving.rsrp,
        cellId: serving.cellId,
        handover,
      });
    }
    if (handover && previous) {
      handovers.unshift({
        at: scan.snapshot.capturedAt,
        from: previous.label,
        to: `${serving.rat} ${serving.cellId}`,
      });
    }
    previous = { key, label: `${serving.rat} ${serving.cellId}` };
  }

  return {
    samples: samples.slice(-30),
    handovers: handovers.slice(0, 20),
  };
}
