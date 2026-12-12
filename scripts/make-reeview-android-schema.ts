/**
 * Writes contracts/reeview.android.schema.json: the self-contained schema of a
 * published reeview.json for the Android app (see src/main/reeviewAndroidSchema.ts
 * and docs/interop/REEVIEW_ANDROID_FA.md). Deterministic.
 *
 *   npm run schema:reeview-android
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.join(__dirname, "..");
process.env.REEDANCE_CONTRACTS_DIR ??= path.join(repo, "contracts");

async function main(): Promise<void> {
  const { androidSchemaProblems, buildAndroidReeviewSchema } =
    await import("../src/main/reeviewAndroidSchema");
  const schema = buildAndroidReeviewSchema();
  const problems = androidSchemaProblems(schema);
  if (problems.length) throw new Error(problems.join("\n"));
  const out = path.join(repo, "contracts", "reeview.android.schema.json");
  fs.writeFileSync(out, `${JSON.stringify(schema, null, 2)}\n`);
  console.log(
    `wrote ${path.relative(repo, out)} (${Object.keys(schema.$defs as object).length} definitions)`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
