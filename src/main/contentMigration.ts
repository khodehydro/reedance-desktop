/**
 * One-time move of stored projects to the 1.0.74 content shape (database
 * migration v11, src/main/db.ts):
 *
 * - songs: `idioms` joins `sentences` (one list, every item has a `kind`:
 *   existing sentences become "sentence", idioms "idiom"); the internal
 *   free-text `notes` string becomes `authorNotes`; `notes` is the new list of
 *   learner notes (empty until the content agent writes them);
 *   `highlights.idioms` and voice `links.idiomIds` follow into the sentence
 *   lists; an `idAliases` entry of kind "idiom" becomes "sentence".
 * - ReeTalk: `learning.phrases` becomes `learning.sentences` (kind
 *   "expression") and `learning.notes` starts empty.
 * - ReeView films: a card's `idioms` join its `sentences` (kind "idiom") and
 *   the censor log counts `sentences`.
 *
 * Pure JSON work: no shared module or schema is imported, so the operator
 * edition carries it too. Content written from 1.0.74 on never needs it.
 */

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);

function withKind(item: Json, kind: string): Json {
  if (typeof item.kind === "string") return item;
  const { id, ...rest } = item;
  return { id, kind, ...rest };
}

/** Songs: returns true when anything changed. */
export function migrateSongContent(content: Json): boolean {
  if (content.contentType === "reetalk") return migrateReetalkContent(content);
  let changed = false;
  // Story (removed in 1.0.76): older JSONs carry it; it is dropped on the way in.
  if ("story" in content) {
    delete content.story;
    changed = true;
  }
  if (typeof content.notes === "string" || content.notes === undefined || content.notes === null) {
    if (typeof content.notes === "string" && content.notes.trim() && content.authorNotes === undefined) content.authorNotes = content.notes;
    content.notes = [];
    changed = true;
  }
  const sentences = list(content.sentences);
  const hadKinds = sentences.every((item) => typeof item.kind === "string");
  const merged = sentences.map((item) => withKind(item, "sentence"));
  const taken = new Set(merged.map((item) => String(item.id)));
  const renamed = new Map<string, string>();
  if (Array.isArray(content.idioms)) {
    for (const idiom of list(content.idioms)) {
      let id = String(idiom.id);
      if (taken.has(id)) {
        let next = `${id}-idiom`;
        for (let n = 2; taken.has(next); n += 1) next = `${id}-idiom-${n}`;
        renamed.set(id, next);
        id = next;
      }
      taken.add(id);
      merged.push(withKind({ ...idiom, id }, "idiom"));
    }
    delete content.idioms;
    changed = true;
  }
  if (!hadKinds || changed) content.sentences = merged;
  const fromIdiom = (id: unknown): string => renamed.get(String(id)) ?? String(id);

  if (isObject(content.highlights) && Array.isArray(content.highlights.idioms)) {
    const highlights = content.highlights;
    const current = list(highlights.sentences);
    const seen = new Set(current.map((entry) => String(entry.sentenceId)));
    for (const entry of list(highlights.idioms)) {
      const { idiomId, ...reason } = entry;
      const sentenceId = fromIdiom(idiomId);
      if (seen.has(sentenceId) || current.length >= 8) continue;
      seen.add(sentenceId);
      current.push({ sentenceId, ...reason });
    }
    delete highlights.idioms;
    if (current.length) highlights.sentences = current;
    else delete highlights.sentences;
    if (!["vocabulary", "grammar", "sentences"].some((key) => Array.isArray(highlights[key]) && (highlights[key] as unknown[]).length)) delete content.highlights;
    changed = true;
  }

  if (isObject(content.voices)) {
    for (const box of list(content.voices.boxes)) {
      const links = box.links;
      if (!isObject(links) || !Array.isArray(links.idiomIds)) continue;
      const ids = [...(Array.isArray(links.sentenceIds) ? links.sentenceIds.map(String) : [])];
      for (const id of links.idiomIds) if (!ids.includes(fromIdiom(id)) && ids.length < 4) ids.push(fromIdiom(id));
      delete links.idiomIds;
      if (ids.length) links.sentenceIds = ids;
      changed = true;
    }
  }

  for (const alias of list(content.idAliases)) {
    if (alias.kind !== "idiom") continue;
    alias.kind = "sentence";
    alias.to = fromIdiom(alias.to);
    changed = true;
  }
  return changed;
}

export function migrateReetalkContent(content: Json): boolean {
  const learning = content.learning;
  if (!isObject(learning)) return false;
  let changed = false;
  if (Array.isArray(learning.phrases)) {
    const { phrases, ...rest } = learning;
    const next: Json = {};
    for (const [key, value] of Object.entries(rest)) {
      next[key] = value;
      if (key === "grammar") next.sentences = list(phrases).map((item) => withKind(item, "expression"));
    }
    if (!("sentences" in next)) next.sentences = list(phrases).map((item) => withKind(item, "expression"));
    for (const key of Object.keys(learning)) delete learning[key];
    Object.assign(learning, next);
    changed = true;
  }
  if (!Array.isArray(learning.notes)) {
    const { questions, ...rest } = learning;
    for (const key of Object.keys(learning)) delete learning[key];
    Object.assign(learning, rest, { notes: [] }, questions === undefined ? {} : { questions });
    changed = true;
  }
  return changed;
}

/** A stored ReeView project document (`<studio>/reeview/projects/<id>.json`). */
export function migrateReeviewDoc(doc: Json): boolean {
  return isObject(doc.draft) ? migrateReeviewDraft(doc.draft) : false;
}

/** A bare ReeView draft (the JSON the content agent writes, or a pack's reeview.json). */
export function migrateReeviewDraft(draft: Json): boolean {
  let changed = false;
  for (const card of list(draft.cards)) {
    if (!Array.isArray(card.idioms)) continue;
    const sentences = [...list(card.sentences), ...list(card.idioms).map((item) => withKind(item, "idiom"))];
    const next: Json = {};
    for (const [key, value] of Object.entries(card)) {
      if (key === "idioms") next.sentences = sentences;
      else if (key !== "sentences") next[key] = value;
    }
    for (const key of Object.keys(card)) delete card[key];
    Object.assign(card, next);
    changed = true;
  }
  for (const entry of list(draft.censorLog)) {
    const removed = entry.removed;
    if (!isObject(removed) || !("idioms" in removed)) continue;
    const next: Json = {};
    for (const [key, value] of Object.entries(removed)) next[key === "idioms" ? "sentences" : key] = value;
    entry.removed = next;
    changed = true;
  }
  return changed;
}
