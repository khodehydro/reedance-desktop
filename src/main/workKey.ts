/**
 * Work-package key (1.0.55, `.rdwork`): embedded in Reedance Studio and in
 * Reedance Operator. It is NOT the `.rdpack` key: the operator app can read
 * and write work packages, never a pack for the Android app. Its job is to
 * keep the package closed to random tools and to detect any change to it
 * (AES-256-GCM), not to hide the work from the operator who made it.
 */
export const WORK_KEY_ID = "work-1";

const WORK_KEY_HEX = "87b2456654fa3a8b3b4bb17f9e155421a0309460d9eee8175da7340e5e2f6c3f";

export function workKey(): Buffer {
  const key = Buffer.from(WORK_KEY_HEX, "hex");
  if (key.length !== 32) throw new Error("work key is corrupt");
  return key;
}
