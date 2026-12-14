/**
 * The studio's work-package secret (1.0.57, `.rdwork` format 2). STUDIO ONLY:
 * the operator build replaces this module with a stub (scripts/edition.mjs)
 * and scripts/check-edition.mjs fails the build if these bytes reach it.
 *
 *  - box seed:  X-Wing (ML-KEM-768 + X25519) secret key. Every operator
 *    package is encrypted to its public half (src/main/workStudioPublic.ts),
 *    so only Reedance Studio can open what an operator sends.
 *  - sign seed: Ed25519. Packages the studio sends back are signed with it;
 *    Reedance Operator checks the signature against the public half.
 *
 * Changing either seed means a new STUDIO_WORK_KEY_ID and a new operator
 * build (every operator app holds the public halves).
 */
export const STUDIO_WORK_BOX_SEED_HEX = "46df06f84d48a83d7f81b477e90c64c274604590c07020eda32ca606520ed7b6";

export const STUDIO_WORK_SIGN_SEED_HEX = "2280356921be5a008d212409445d3896278a939f0ed2c0be71bf7ddb87ad499e";

function seed(hex: string, name: string): Buffer {
  const bytes = Buffer.from(hex, "hex");
  if (bytes.length !== 32) throw new Error(`${name} is corrupt`);
  return bytes;
}

export function studioWorkSeeds(): { signSeed: Buffer; boxSeed: Buffer } {
  return { signSeed: seed(STUDIO_WORK_SIGN_SEED_HEX, "studio work sign seed"), boxSeed: seed(STUDIO_WORK_BOX_SEED_HEX, "studio work box seed") };
}
