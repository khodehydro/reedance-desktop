/**
 * Sync preservation (1.0.27).
 *
 * Timings belong to *text*: a lyric line, a ReeTalk turn or a story line is
 * timed against the audio because of what is sung or spoken. Replacing a JSON
 * (or editing the learning layer) must therefore never move, drop or scramble
 * a timing just because ids were renumbered, lines were inserted, or tokens /
 * translations / vocabulary changed.
 *
 * `planSyncCarry` decides, for every unit of the new content, which unit of
 * the previous content its timing comes from:
 *
 *   1. same id and same text                    → kept in place
 *   2. ids that only exist on one side, matched by identical text, in order
 *      (renumbered or inserted lines, repeated choruses pair up in sequence)
 *   3. same id, text edited (typo fix)           → kept, review needed
 *
 * Previous units that end up with no successor are "orphaned": the studio parks
 * their timing instead of deleting it, so it comes back when the line returns
 * (see `matchParked`).
 */

/** Loose comparison key: case, punctuation, symbols and spacing do not matter. */
export function syncTextKey(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Exact comparison text used for review binding (only spacing is normalised). */
export function syncExactText(text: string | null | undefined): string {
  return (text ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
}

export interface CarryUnit {
  id: string;
  text: string;
}

export interface CarryPlan {
  /** next id → previous id whose timing it inherits. */
  sources: Map<string, string>;
  /** Next ids that inherited from a *different* id (renumbered / moved). */
  moved: string[];
  /** Next ids whose exact text differs from their source (timing kept, review again). */
  textChanged: string[];
  /** Next ids with no predecessor at all. */
  fresh: string[];
  /** Previous ids nobody inherits from. */
  orphaned: string[];
}

/**
 * Pair two id lists by text key, in order. Units with an empty key never pair
 * by text (blank lines carry no identity).
 */
export function pairByText<T extends { id: string; key: string }>(from: readonly T[], to: readonly T[]): Array<[string, string]> {
  const queues = new Map<string, string[]>();
  for (const unit of to) {
    if (!unit.key) continue;
    const queue = queues.get(unit.key);
    if (queue) queue.push(unit.id);
    else queues.set(unit.key, [unit.id]);
  }
  const pairs: Array<[string, string]> = [];
  for (const unit of from) {
    if (!unit.key) continue;
    const target = queues.get(unit.key)?.shift();
    if (target !== undefined) pairs.push([unit.id, target]);
  }
  return pairs;
}

export function planSyncCarry(previous: readonly CarryUnit[], next: readonly CarryUnit[]): CarryPlan {
  const prev = previous.map((unit) => ({ id: unit.id, key: syncTextKey(unit.text), exact: syncExactText(unit.text) }));
  const after = next.map((unit) => ({ id: unit.id, key: syncTextKey(unit.text), exact: syncExactText(unit.text) }));
  const prevById = new Map(prev.map((unit) => [unit.id, unit]));
  const sources = new Map<string, string>();
  const used = new Set<string>();

  // 1. Same id, same text.
  for (const unit of after) {
    const before = prevById.get(unit.id);
    if (before && before.key === unit.key && !used.has(before.id)) {
      sources.set(unit.id, before.id);
      used.add(before.id);
    }
  }
  // 2. Text match among the leftovers, in order.
  const leftPrev = prev.filter((unit) => !used.has(unit.id));
  const leftNext = after.filter((unit) => !sources.has(unit.id));
  for (const [from, to] of pairByText(leftPrev, leftNext)) {
    sources.set(to, from);
    used.add(from);
  }
  // 3. Same id, edited text.
  for (const unit of after) {
    if (sources.has(unit.id)) continue;
    const before = prevById.get(unit.id);
    if (before && !used.has(before.id)) {
      sources.set(unit.id, before.id);
      used.add(before.id);
    }
  }

  const exactById = new Map(prev.map((unit) => [unit.id, unit.exact]));
  const moved: string[] = [];
  const textChanged: string[] = [];
  const fresh: string[] = [];
  for (const unit of after) {
    const source = sources.get(unit.id);
    if (source === undefined) {
      fresh.push(unit.id);
      continue;
    }
    if (source !== unit.id) moved.push(unit.id);
    if (exactById.get(source) !== unit.exact) textChanged.push(unit.id);
  }
  const orphaned = prev.filter((unit) => !used.has(unit.id)).map((unit) => unit.id);
  return { sources, moved, textChanged, fresh, orphaned };
}

export interface ParkedTiming {
  lineId: string;
  /** `syncTextKey` of the line when it was parked. */
  textKey: string;
  startMs: number | null;
  endMs: number | null;
  /** Origin of the timing (lyric track, 1.0.40). */
  source?: string | null;
  confidence?: number | null;
}

/**
 * Bring parked timings back to units that have none: first the same id with
 * the same text, then any unit with the same text (parked timings are taken in
 * audio order, units in content order). Returns unit id → parked lineId.
 */
export function matchParked(units: readonly CarryUnit[], parked: readonly ParkedTiming[]): Map<string, string> {
  const result = new Map<string, string>();
  const taken = new Set<string>();
  const byId = new Map(parked.map((entry) => [entry.lineId, entry]));
  const keyed = units.map((unit) => ({ id: unit.id, key: syncTextKey(unit.text) }));
  for (const unit of keyed) {
    const entry = byId.get(unit.id);
    if (entry && unit.key && entry.textKey === unit.key) {
      result.set(unit.id, entry.lineId);
      taken.add(entry.lineId);
    }
  }
  const ordered = [...parked]
    .filter((entry) => !taken.has(entry.lineId))
    .sort((a, b) => (a.startMs ?? Number.MAX_SAFE_INTEGER) - (b.startMs ?? Number.MAX_SAFE_INTEGER))
    .map((entry) => ({ id: entry.lineId, key: entry.textKey }));
  const leftUnits = keyed.filter((unit) => !result.has(unit.id));
  for (const [from, to] of pairByText(ordered, leftUnits)) result.set(to, from);
  return result;
}
