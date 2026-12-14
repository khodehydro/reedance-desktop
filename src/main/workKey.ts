/**
 * Work-package key of format 1 (1.0.55, `.rdwork` "RDWORK1"). It was embedded
 * in both apps, so it proves nothing about who made a package. From 1.0.57 it
 * is STUDIO ONLY (the operator build stubs it) and is used only to open old
 * packages, which the studio shows as «قدیمی، بدون امضا». New packages use
 * format 2 (src/main/workSeal.ts).
 */
export const WORK_KEY_ID = "work-1";

const WORK_KEY_HEX = "87b2456654fa3a8b3b4bb17f9e155421a0309460d9eee8175da7340e5e2f6c3f";

export function workKey(): Buffer {
  const key = Buffer.from(WORK_KEY_HEX, "hex");
  if (key.length !== 32) throw new Error("work key is corrupt");
  return key;
}
