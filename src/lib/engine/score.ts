import {
  cellKey,
  isKnownCell,
  knownCellKeyByIdentity,
  learn,
  rsrpFarAboveHistory,
  signalInsideRange,
} from "./baseline";
import { assess, shouldLearn } from "./detect";
import type {
  Assessment,
  Baseline,
  Finding,
  HoldState,
  Place,
  Snapshot,
  Watchlist,
} from "./types";

export const BASELINE_NOT_LOADED =
  "The home-lab baseline is not loaded. This scan was left unscored.";

export const HOLD_POLLS_BEFORE_FINDING = 2;

export function homeLabBaselineLoaded(place: Place): boolean {
  return place.id === "home" && place.labLoaded === true && place.baseline.ready;
}

export type ScoreResult =
  | { scored: false; reason: string; baseline: Baseline; hold: HoldState | null; assessment: null }
  | {
      scored: true;
      reason: null;
      baseline: Baseline;
      hold: HoldState | null;
      assessment: Assessment;
    };

function servingOf(snapshot: Snapshot) {
  return snapshot.cells.find((cell) => cell.serving) ?? null;
}

export function knownCellHoldReason(
  baseline: Baseline,
  serving: NonNullable<Assessment["serving"]>,
  kind: "odd" | "strong" | "spoof" = "odd",
): string {
  if (kind === "spoof") {
    return "This known cell is showing a different operator or tracking area. This is one held poll on the known cell, not a new cell.";
  }

  const memory = baseline.cells[cellKey(serving)];
  const outside: string[] = [];
  if (
    serving.rsrp !== undefined &&
    memory?.rsrpMin !== undefined &&
    memory.rsrpMax !== undefined &&
    (serving.rsrp < memory.rsrpMin || serving.rsrp > memory.rsrpMax)
  ) {
    outside.push(
      `RSRP ${serving.rsrp} dBm sits outside the learned range of ${memory.rsrpMin} to ${memory.rsrpMax} dBm`,
    );
  }
  if (
    serving.rsrq !== undefined &&
    memory?.rsrqMin !== undefined &&
    memory.rsrqMax !== undefined &&
    (serving.rsrq < memory.rsrqMin || serving.rsrq > memory.rsrqMax)
  ) {
    outside.push(
      `RSRQ ${serving.rsrq} dB sits outside the learned range of ${memory.rsrqMin} to ${memory.rsrqMax} dB`,
    );
  }

  const detail =
    outside.length > 0
      ? `${outside.join(". ")}.`
      : "One reading sat outside the learned range.";
  if (kind === "strong") {
    return `${detail} This is one strong poll on the known cell, not a new cell.`;
  }
  return `${detail} This is one odd poll on the known cell, not a new cell.`;
}

function scanMatchesPlace(baseline: Baseline, snapshot: Snapshot): boolean {
  return snapshot.cells.some((cell) => isKnownCell(baseline, cell));
}

function holdFinding(
  snapshot: Snapshot,
  kind: HoldState["kind"],
  title: string,
  detail: string,
  evidence: string[],
  cellKeyValue?: string,
): Finding {
  const level = kind === "watch" ? "watch" : kind;
  return {
    id: `${snapshot.id}:${kind}:${cellKeyValue ?? "site"}`,
    code: kind,
    level,
    title,
    detail,
    evidence,
    cellKey: cellKeyValue,
  };
}

function nextHold(
  previous: HoldState | null | undefined,
  kind: HoldState["kind"],
  key: string,
): HoldState {
  if (previous && previous.kind === kind && previous.key === key) {
    return { kind, key, polls: previous.polls + 1 };
  }
  return { kind, key, polls: 1 };
}

export function assessHomeScan(
  snapshot: Snapshot,
  place: Place,
  previous: Snapshot | null,
  watchlist: Watchlist,
): { assessment: Assessment; hold: HoldState | null } {
  const baseline = place.baseline;
  const serving = servingOf(snapshot);
  const previousServing = previous ? servingOf(previous) : null;
  const base = assess(snapshot, baseline, previous, watchlist);

  if (!serving) {
    return {
      assessment: { level: "hold", findings: [], serving: null },
      hold: null,
    };
  }

  const known = isKnownCell(baseline, serving);
  const knownKey = knownCellKeyByIdentity(baseline, serving);
  const knownParts = knownKey?.split(":") ?? [];
  const operatorOrAreaChanged =
    knownKey !== null &&
    !known &&
    (knownParts[1] !== serving.mcc ||
      knownParts[2] !== serving.mnc ||
      Number(knownParts[3]) !== serving.area);

  if (operatorOrAreaChanged) {
    const hold = nextHold(place.hold, "spoof", `${serving.cellId}:${serving.mcc}:${serving.mnc}:${serving.area}`);
    if (hold.polls < HOLD_POLLS_BEFORE_FINDING) {
      return {
        assessment: {
          level: "hold",
          findings: [],
          serving,
          reason: knownCellHoldReason(baseline, serving, "spoof"),
        },
        hold,
      };
    }
    const finding = holdFinding(
      snapshot,
      "spoof",
      "Known cell changed operator or tracking area",
      "A cell this place already knows is showing a different operator or tracking area. One poll is held. This finding waited for a later poll.",
      [
        `${serving.rat} ${serving.mcc}-${serving.mnc} cell ${serving.cellId} area ${serving.area}`,
        `Held for ${hold.polls} polls`,
      ],
      cellKey(serving),
    );
    return { assessment: { level: "spoof", findings: [finding], serving }, hold };
  }

  if (known && rsrpFarAboveHistory(baseline, serving)) {
    const hold = nextHold(place.hold, "drift", cellKey(serving));
    if (hold.polls < HOLD_POLLS_BEFORE_FINDING) {
      return {
        assessment: {
          level: "hold",
          findings: [],
          serving,
          reason: knownCellHoldReason(baseline, serving, "strong"),
        },
        hold,
      };
    }
    const memory = baseline.cells[cellKey(serving)];
    const finding = holdFinding(
      snapshot,
      "drift",
      "Known cell is far stronger than its own history",
      "The serving cell is known here, and its signal is far above the range learned for that cell. One poll is held. This finding waited for a later poll.",
      [
        `Serving RSRP ${serving.rsrp} dBm`,
        memory?.rsrpMax !== undefined ? `Learned RSRP up to ${memory.rsrpMax} dBm` : "Learned RSRP range unavailable",
        `Held for ${hold.polls} polls`,
      ],
      cellKey(serving),
    );
    return { assessment: { level: "drift", findings: [finding], serving }, hold };
  }

  if (known && signalInsideRange(baseline, serving)) {
    const watchFindings = base.findings.filter(
      (item) => item.code === "watchlist-cell" || item.code === "watchlist-site" || item.code === "cipher-change",
    );
    if (watchFindings.length > 0) {
      return { assessment: { ...base, findings: watchFindings, level: base.level }, hold: null };
    }
    return { assessment: { level: "clear", findings: [], serving }, hold: null };
  }

  if (!known) {
    const muchStronger =
      serving.rsrp !== undefined &&
      previousServing?.rsrp !== undefined &&
      serving.rsrp >= previousServing.rsrp + 12;
    const continuingWatch = place.hold?.kind === "watch" && place.hold.key === cellKey(serving);
    if (muchStronger || continuingWatch) {
      const hold = nextHold(place.hold, "watch", cellKey(serving));
      if (hold.polls < HOLD_POLLS_BEFORE_FINDING) {
        return {
          assessment: {
            level: "new",
            findings: base.findings.filter((item) => item.code === "unknown-serving"),
            serving,
          },
          hold,
        };
      }
      const earlierServing =
        previousServing && cellKey(previousServing) !== cellKey(serving) ? previousServing : null;
      const finding = holdFinding(
        snapshot,
        "watch",
        "New cell is much stronger than the previous serving cell",
        "A cell this place has not served is much stronger than the previous serving cell. The first poll stayed New. Watch starts after that hold.",
        [
          `Serving RSRP ${serving.rsrp} dBm`,
          earlierServing?.rsrp !== undefined
            ? `Previous serving RSRP ${earlierServing.rsrp} dBm`
            : "Previous serving cell was the earlier home-lab cell",
          `Held for ${hold.polls} polls`,
        ],
        cellKey(serving),
      );
      return { assessment: { level: "watch", findings: [finding], serving }, hold };
    }
    return {
      assessment: {
        level: "new",
        findings: base.findings.filter((item) => item.code === "unknown-serving"),
        serving,
      },
      hold: null,
    };
  }

  if (!scanMatchesPlace(baseline, snapshot)) {
    return {
      assessment: { level: "new", findings: [], serving },
      hold: null,
    };
  }

  const level = base.level === "clear" ? "hold" : base.level;
  return {
    assessment: {
      level,
      findings: base.findings,
      serving,
      reason: level === "hold" ? knownCellHoldReason(baseline, serving, "odd") : undefined,
    },
    hold: null,
  };
}

export function scoreHomeScan(
  snapshot: Snapshot,
  place: Place,
  previous: Snapshot | null,
  watchlist: Watchlist,
): ScoreResult {
  if (!homeLabBaselineLoaded(place)) {
    return {
      scored: false,
      reason: BASELINE_NOT_LOADED,
      baseline: place.baseline,
      hold: place.hold ?? null,
      assessment: null,
    };
  }

  const judged = assessHomeScan(snapshot, place, previous, watchlist);
  const matches = scanMatchesPlace(place.baseline, snapshot);
  const assessment =
    !matches && judged.assessment.level === "clear"
      ? { ...judged.assessment, level: "new" as const, findings: judged.assessment.findings }
      : judged.assessment;
  const baseline =
    matches &&
    snapshot.cells.length > 0 &&
    assessment.level === "clear" &&
    shouldLearn(assessment, place.baseline)
      ? learn(place.baseline, snapshot)
      : place.baseline;

  return {
    scored: true,
    reason: null,
    baseline,
    hold: judged.hold,
    assessment,
  };
}
