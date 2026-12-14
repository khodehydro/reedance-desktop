/**
 * Writes contracts/fixtures/entitlement/vectors.json: the shared test cases of
 * the offline subscription check (src/shared/entitlement.ts, Android
 * EntitlementVectorsTest). Deterministic.
 *
 *   npm run fixture:entitlement
 */
import fs from "node:fs";
import path from "node:path";
import { buildEntitlementVectors } from "../src/main/entitlementVectors";

const out = path.join(__dirname, "..", "contracts", "fixtures", "entitlement", "vectors.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
const vectors = buildEntitlementVectors();
fs.writeFileSync(out, `${JSON.stringify(vectors, null, 2)}\n`);
console.log(`wrote ${path.relative(process.cwd(), out)} (${vectors.evaluate.length} evaluate, ${vectors.accept.length} accept, ${vectors.locks.length} lock cases)`);
