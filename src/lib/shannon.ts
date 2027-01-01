import type { BasebandEvent, BasebandKind } from "./engine/types";

const KINDS: BasebandKind[] = ["identity-request", "cipher-downgrade", "null-cipher", "note"];

export function basebandFromShannon(event: unknown): BasebandEvent | null {
  if (typeof event !== "object" || event === null) return null;
  const raw = event as { kind?: unknown; detail?: unknown };
  if (typeof raw.kind !== "string" || !KINDS.includes(raw.kind as BasebandKind)) return null;
  return {
    kind: raw.kind as BasebandKind,
    detail:
      typeof raw.detail === "string" && raw.detail.trim()
        ? raw.detail.trim()
        : raw.kind,
  };
}

export function attachBaseband(events: BasebandEvent[], next: BasebandEvent, limit = 20): BasebandEvent[] {
  return [...events, next].slice(-limit);
}
