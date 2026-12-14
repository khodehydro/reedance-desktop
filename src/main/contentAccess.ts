/**
 * Access tier per content id (1.0.59): stored next to the project, chosen in
 * the export tab and written into the pack at export (src/shared/access.ts).
 * The id is the one the app installs under: songId, ReeTalk dialogueId or
 * ReeView movieId. They never collide (different shapes).
 */
import { cleanAccessTier, type ContentAccessTier } from "../shared/access";
import { audit, flushNow, get, run } from "./db";
import { getSettings } from "./settings";
import { nowIso } from "./util";

export function getContentAccess(contentId: string): ContentAccessTier | null {
  return cleanAccessTier(get<{ tier: string }>("SELECT tier FROM content_access WHERE content_id = ?", [contentId])?.tier);
}

/** Store (or clear with null) the tier. Returns the stored value. */
export function setContentAccess(contentId: string, tier: ContentAccessTier | null, auditTarget?: string): ContentAccessTier | null {
  const previous = getContentAccess(contentId);
  if (tier === null) run("DELETE FROM content_access WHERE content_id = ?", [contentId]);
  else {
    run(
      `INSERT INTO content_access(content_id, tier, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(content_id) DO UPDATE SET tier = excluded.tier, updated_at = excluded.updated_at`,
      [contentId, tier, nowIso()],
    );
  }
  if (previous !== tier && auditTarget) audit(auditTarget, "access-tier-set", "operator", { contentId, from: previous, to: tier });
  flushNow();
  return tier;
}

export interface AccessDecision {
  /** The tier this export carries in the Studio history (null = not chosen, switch off). */
  tier: ContentAccessTier | null;
  /** Whether the content JSON of the pack gets `access` (Settings → publishAccess). */
  embed: boolean;
}

/**
 * The tier of one export: the one passed with the export (saved for next
 * time), else the stored one. With «write the access tier into the pack» on,
 * a tier is required: an export must never silently default to free.
 */
export function resolveExportAccess(contentId: string, requested: unknown, auditTarget: string): AccessDecision {
  const asked = cleanAccessTier(requested);
  if (requested !== undefined && requested !== null && asked === null) throw new Error('access must be "free" or "premium"');
  if (asked) setContentAccess(contentId, asked, auditTarget);
  const tier = asked ?? getContentAccess(contentId);
  const embed = getSettings().publishAccess === true;
  if (embed && tier === null) {
    throw new Error("choose the access of this pack first: free or premium / اول نوع دسترسی بسته را انتخاب کنید: رایگان یا پریمیوم");
  }
  return { tier, embed: embed && tier !== null };
}
