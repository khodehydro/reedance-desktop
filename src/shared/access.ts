/**
 * Content access tier (1.0.59): free or premium, chosen by the owner at the
 * final export and written into the pack itself, so the Android app knows —
 * offline, for every installed song, dialogue or film and everything that
 * came from it (words, grammar, story, class, voices, review cards) — what to
 * lock when the user's subscription ends.
 *
 *   lesson.json    (song)     "access": { "tier": "premium" }
 *   dialogue.json  (ReeTalk)  "access": { "tier": "premium" }
 *   reeview.json   (ReeView)  "access": { "tier": "premium" }
 *
 * A pack without `access` (made before 1.0.59, or with the Settings switch
 * off) carries no tier: the app falls back to the catalog record and then to
 * free. Contract: contracts/lesson-access.fragment.json; Android guide:
 * docs/interop/PREMIUM_ACCESS_ANDROID_FA.md.
 */
export const CONTENT_ACCESS_TIERS = ["free", "premium"] as const;
export type ContentAccessTier = (typeof CONTENT_ACCESS_TIERS)[number];

/** The block inside the pack. Exactly one key; older apps' strict schemas know it only from the fragment. */
export interface ContentAccess {
  tier: ContentAccessTier;
}

export function isAccessTier(value: unknown): value is ContentAccessTier {
  return value === "free" || value === "premium";
}

/** Clean IPC / stored input: a tier or null (not chosen yet). */
export function cleanAccessTier(value: unknown): ContentAccessTier | null {
  return isAccessTier(value) ? value : null;
}

export const ACCESS_LABELS: Record<ContentAccessTier, { fa: string; en: string }> = {
  free: { fa: "رایگان", en: "Free" },
  premium: { fa: "پریمیوم (اشتراکی)", en: "Premium (subscription)" },
};

/**
 * The site catalog has said `"free"` / `"paid"` since ReeTalk; `premium` in a
 * pack is `paid` in the catalog. The panel derives the catalog value from the
 * pack (`catalogAccessOf`).
 */
export type CatalogAccess = "free" | "paid";
export function catalogAccessOf(tier: ContentAccessTier): CatalogAccess {
  return tier === "premium" ? "paid" : "free";
}

/** What a content JSON from a pack says: the tier, and whether the pack declared it at all. */
export function readPackAccess(content: unknown): { tier: ContentAccessTier; declared: boolean } | { error: string } {
  if (!content || typeof content !== "object" || Array.isArray(content)) return { error: "content is not an object" };
  const raw = (content as Record<string, unknown>).access;
  if (raw === undefined) return { tier: "free", declared: false };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "access must be an object" };
  const keys = Object.keys(raw);
  if (keys.length !== 1 || keys[0] !== "tier") return { error: 'access must have exactly one key, "tier"' };
  const tier = (raw as Record<string, unknown>).tier;
  if (!isAccessTier(tier)) return { error: 'access.tier must be "free" or "premium"' };
  return { tier, declared: true };
}

/**
 * The tier the app enforces for an installed pack: the pack when it declares
 * one (it is authenticated by the pack key; the catalog is only a listing),
 * else the catalog record saved at install time (`paid` or anything unknown =
 * premium, the existing app rule), else free.
 */
export function effectiveAccess(pack: { tier: ContentAccessTier; declared: boolean } | null, catalog: string | null | undefined): ContentAccessTier {
  if (pack?.declared) return pack.tier;
  if (catalog === undefined || catalog === null) return "free";
  return catalog === "free" ? "free" : "premium";
}
