import {
  isKnownCell,
  learnedRsrp,
  lteSiteId,
  medianServingRsrp,
  operatorKey,
  typicalNeighborCount,
  cellKey,
} from "./baseline";
import type {
  Assessment,
  Baseline,
  Cell,
  Finding,
  Level,
  Snapshot,
  Watchlist,
} from "./types";

const LEVEL_RANK: Record<Level, number> = {
  clear: 0,
  hold: 1,
  new: 1,
  watch: 2,
  drift: 2,
  spoof: 2,
  elevated: 3,
  alert: 4,
};

function stronger(a: Level, b: Level): Level {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

function finding(
  snapshot: Snapshot,
  partial: Omit<Finding, "id">,
): Finding {
  return {
    ...partial,
    id: `${snapshot.id}:${partial.code}:${partial.cellKey ?? "site"}`,
  };
}

function servingCell(snapshot: Snapshot): Cell | null {
  return snapshot.cells.find((cell) => cell.serving) ?? null;
}

function formatCell(cell: Cell): string {
  return `${cell.rat} ${cell.mcc}-${cell.mnc} cell ${cell.cellId} area ${cell.area}`;
}

export function assess(
  snapshot: Snapshot,
  baseline: Baseline,
  previous: Snapshot | null,
  watchlist: Watchlist,
): Assessment {
  const findings: Finding[] = [];
  const serving = servingCell(snapshot);
  const neighbors = snapshot.cells.filter((cell) => !cell.serving);

  for (const cell of snapshot.cells) {
    if (watchlist.cellIds.includes(cell.cellId)) {
      findings.push(
        finding(snapshot, {
          code: "watchlist-cell",
          level: "alert",
          title: "Watchlist cell is visible",
          detail:
            "This cell identity is on your watchlist. A match is a reason to investigate, and it is not proof of who is transmitting.",
          evidence: [formatCell(cell), cell.serving ? "Currently serving" : "Seen as a neighbour"],
          cellKey: cellKey(cell),
        }),
      );
    }

    if (cell.rat === "LTE" && watchlist.siteIds.includes(lteSiteId(cell.cellId))) {
      findings.push(
        finding(snapshot, {
          code: "watchlist-site",
          level: "alert",
          title: "Watchlist site is visible",
          detail:
            "The LTE site identifier derived from this cell is on your watchlist.",
          evidence: [
            formatCell(cell),
            `Site id ${lteSiteId(cell.cellId)}`,
          ],
          cellKey: cellKey(cell),
        }),
      );
    }
  }

  if (baseline.ready && serving && !isKnownCell(baseline, serving)) {
    const median = medianServingRsrp(baseline);
    const muchStronger =
      serving.rsrp !== undefined &&
      median !== null &&
      serving.rsrp >= median + 12;
    findings.push(
      finding(snapshot, {
        code: "unknown-serving",
        level: muchStronger ? "elevated" : "new",
        title: "Serving cell is new to this neighbourhood",
        detail: muchStronger
          ? "The phone is attached to a cell that was not learned here, and that cell is much stronger than the usual serving signal."
          : "The phone is attached to a cell that was not part of the learned neighbourhood. A new legitimate cell, or travel, can also cause this.",
        evidence: [
          formatCell(serving),
          serving.rsrp !== undefined ? `Serving RSRP ${serving.rsrp} dBm` : "Serving RSRP unavailable",
          median !== null ? `Usual serving RSRP about ${median} dBm` : "No usual serving signal yet",
        ],
        cellKey: cellKey(serving),
      }),
    );
  }

  if (serving?.rsrp !== undefined) {
    const neighborPowers = neighbors
      .map((cell) => cell.rsrp)
      .filter((value): value is number => value !== undefined);
    const strongestNeighbor =
      neighborPowers.length > 0 ? Math.max(...neighborPowers) : null;
    const median = medianServingRsrp(baseline);
    const learned = learnedRsrp(baseline, serving);
    const closeToOwnHistory =
      learned !== null && Math.abs(serving.rsrp - learned) <= 8;
    const towersDown =
      strongestNeighbor !== null && serving.rsrp >= strongestNeighbor + 15;
    const aboveUsual = median !== null && serving.rsrp >= median + 12;
    const unknown = baseline.ready && !isKnownCell(baseline, serving);

    if (towersDown && (aboveUsual || unknown || !baseline.ready) && !closeToOwnHistory) {
      findings.push(
        finding(snapshot, {
          code: "signal-outlier",
          level: unknown ? "elevated" : "watch",
          title: "Serving signal stands apart from its neighbours",
          detail:
            "The serving cell is far stronger than every neighbour in this scan. That can happen beside a real tower. It matters more when the cell is also new or stronger than this place usually is.",
          evidence: [
            formatCell(serving),
            `Serving RSRP ${serving.rsrp} dBm`,
            `Strongest neighbour ${strongestNeighbor} dBm`,
          ],
          cellKey: cellKey(serving),
        }),
      );
    }
  }

  if (
    baseline.ready &&
    typicalNeighborCount(baseline) >= 2 &&
    neighbors.length === 0 &&
    serving &&
    (!isKnownCell(baseline, serving) ||
      findings.some((item) => item.code === "signal-outlier"))
  ) {
    findings.push(
      finding(snapshot, {
        code: "neighbors-gone",
        level: "elevated",
        title: "Neighbour cells dropped out",
        detail:
          "This place usually shows several neighbour cells. This scan shows only the serving cell, together with another change in that cell.",
        evidence: [
          `Neighbours now: 0`,
          `Usual neighbour count: ${typicalNeighborCount(baseline)}`,
          formatCell(serving),
        ],
        cellKey: cellKey(serving),
      }),
    );
  }

  const previousServing = previous ? servingCell(previous) : null;
  const servingOlder = serving?.rat === "GSM" || serving?.rat === "WCDMA";
  const previousNewer =
    previousServing?.rat === "NR" || previousServing?.rat === "LTE";
  const stayedOnOlderCell =
    Boolean(previousServing && serving && servingOlder) &&
    previousServing?.rat === serving?.rat &&
    previousServing?.cellId === serving?.cellId;
  const placeLearnedOlderRat = Object.keys(baseline.cells).some(
    (key) => key.startsWith("GSM:") || key.startsWith("WCDMA:"),
  );
  if (
    serving &&
    servingOlder &&
    (previousNewer || (stayedOnOlderCell && !placeLearnedOlderRat))
  ) {
    const unknown = baseline.ready && !isKnownCell(baseline, serving);
    findings.push(
      finding(snapshot, {
        code: "rat-downgrade",
        level: unknown ? "alert" : "elevated",
        title: "Radio moved to an older generation",
        detail:
          "The serving radio fell from LTE or 5G to 3G or 2G. Coverage gaps do this too. A sudden downgrade onto an unfamiliar cell is the combination worth keeping.",
        evidence: [
          previousServing
            ? `Previously ${formatCell(previousServing)}`
            : "Previous serving radio was LTE or 5G",
          `Now ${formatCell(serving)}`,
        ],
        cellKey: cellKey(serving),
      }),
    );
  }

  if (
    baseline.ready &&
    serving &&
    baseline.operators.length > 0 &&
    !baseline.operators.includes(operatorKey(serving))
  ) {
    const knownStillVisible = snapshot.cells.some((cell) => isKnownCell(baseline, cell));
    if (knownStillVisible) {
      findings.push(
        finding(snapshot, {
          code: "operator-change",
          level: "elevated",
          title: "Serving operator changed while familiar cells remain",
          detail:
            "The serving network identity is not one this neighbourhood has used, yet cells from the learned neighbourhood are still visible.",
          evidence: [
            `Serving operator ${operatorKey(serving)}`,
            `Learned operators ${baseline.operators.join(", ")}`,
            formatCell(serving),
          ],
          cellKey: cellKey(serving),
        }),
      );
    }
  }

  for (const event of snapshot.baseband) {
    if (event.kind === "identity-request" && serving) {
      findings.push(
        finding(snapshot, {
          code: "identity-while-registered",
          level: "elevated",
          title: "Identity request while already on a serving cell",
          detail:
            "The baseband feed reported an identity request while a serving cell was present. Networks also request identity during some legitimate procedures, so this is an indicator to review with the cell scan.",
          evidence: [event.detail, formatCell(serving)],
          cellKey: cellKey(serving),
        }),
      );
    }

    if (event.kind === "cipher-downgrade" || event.kind === "null-cipher") {
      findings.push(
        finding(snapshot, {
          code: "cipher-change",
          level: "alert",
          title:
            event.kind === "null-cipher"
              ? "Null cipher reported"
              : "Cipher downgrade reported",
          detail:
            "The baseband feed reported a weaker or absent cipher. Keep the surrounding cell scan with this event.",
          evidence: [event.detail],
          cellKey: serving ? cellKey(serving) : undefined,
        }),
      );
    }
  }

  const level = findings.reduce<Level>(
    (current, item) => stronger(current, item.level),
    "clear",
  );

  return { level, findings, serving };
}

export function shouldLearn(assessment: Assessment, baseline: Baseline): boolean {
  if (!baseline.ready) {
    return assessment.level === "clear" || assessment.level === "watch";
  }
  return assessment.level === "clear";
}
