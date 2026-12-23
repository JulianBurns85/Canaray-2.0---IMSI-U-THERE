import { learn } from "./baseline";
import { assess, shouldLearn } from "./detect";
import type { Assessment, Baseline, Place, Snapshot, Watchlist } from "./types";

export const BASELINE_NOT_LOADED =
  "The home-lab baseline is not loaded. This scan was left unscored.";

export function homeLabBaselineLoaded(place: Place): boolean {
  return place.id === "home" && place.labLoaded === true && place.baseline.ready;
}

export type ScoreResult =
  | { scored: false; reason: string; baseline: Baseline; assessment: null }
  | { scored: true; reason: null; baseline: Baseline; assessment: Assessment };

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
      assessment: null,
    };
  }

  const assessment = assess(snapshot, place.baseline, previous, watchlist);
  const baseline =
    snapshot.cells.length > 0 && shouldLearn(assessment, place.baseline)
      ? learn(place.baseline, snapshot)
      : place.baseline;

  return { scored: true, reason: null, baseline, assessment };
}
