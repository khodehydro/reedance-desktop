/**
 * Pack files and versions (1.0.72), shared by the song, ReeTalk and ReeView
 * exports. A pack is `<archive>/<lang>/<id>/v000003.rdpack`: the version only,
 * no hash. Packs are deterministic, so building the same content and version
 * again writes nothing new (the file is already exactly that pack).
 */
import fs from "node:fs";
import { writeFileAtomic } from "./paths";
import { parsePackName, VERSION_TAKEN } from "../shared/packNames";
import type { PackPlacementKind } from "../shared/types";

/** Highest `v000003.rdpack` in a package folder (0 = none or no folder). */
export function highestVersionFile(dir: string | null): number {
  if (!dir) return 0;
  let best = 0;
  try {
    for (const file of fs.readdirSync(dir)) best = Math.max(best, parsePackName(file)?.version ?? 0);
  } catch {
    /* no folder yet */
  }
  return best;
}

export type PackPlacement = PackPlacementKind;

/**
 * Write the pack as `<dir>/v000003.rdpack`. The same bytes again = "same"
 * (nothing is written: the file is already exactly this pack). Other bytes
 * under a built version are refused unless the owner chose to replace that
 * version (it was never published); otherwise the version must be raised.
 */
export function placePack(
  contentId: string,
  packPath: string,
  pack: Buffer,
  versionCode: number,
  replace: boolean,
  /** Throws when the version may not be replaced (it was published). */
  assertReplaceable?: () => void,
): PackPlacement {
  if (!fs.existsSync(packPath)) {
    writeFileAtomic(packPath, pack, 0o444);
    return "new";
  }
  if (fs.readFileSync(packPath).equals(pack)) return "same";
  if (!replace) {
    throw new Error(
      `${VERSION_TAKEN}: v${versionCode} of "${contentId}" was already built with different content. Raise the version so phones update, or replace v${versionCode} only if it was never published / نسخهٔ ${versionCode} قبلاً با محتوای دیگری ساخته شده است. شمارهٔ نسخه را بالا ببرید تا گوشی‌ها به‌روز شوند، یا فقط اگر نسخهٔ ${versionCode} هنوز منتشر نشده، جایگزینش کنید`,
    );
  }
  assertReplaceable?.();
  try {
    fs.chmodSync(packPath, 0o644);
  } catch {
    /* writeFileAtomic replaces it anyway */
  }
  writeFileAtomic(packPath, pack, 0o444);
  return "replaced";
}

