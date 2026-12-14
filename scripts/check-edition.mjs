import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { OPERATOR_FORBIDDEN_INPUTS, root } from "./edition.mjs";

/**
 * Proof that an operator build (1.0.55) holds none of the studio:
 *
 *  1. dist/edition/{main,renderer}-inputs.json (written by the bundlers) list
 *     every source file in the bundles; none may match OPERATOR_FORBIDDEN_INPUTS
 *     (ReeView, ReeTalk, reels, class, approval / export, the .rdpack code).
 *  2. No file under dist/ contains the embedded .rdpack / signing key bytes
 *     (src/main/crypto/appkey.ts), the studio's work-package secret
 *     (src/main/workStudioKey.ts, 1.0.57), the old shared work key
 *     (src/main/workKey.ts) or the pack magic.
 *
 * Run by scripts/build.mjs after every operator build; exits 1 on any hit.
 */
export function checkOperatorDist(distDir = path.join(root, "dist")) {
  const problems = [];
  const lists = {};
  for (const name of ["main", "renderer"]) {
    const file = path.join(distDir, "edition", `${name}-inputs.json`);
    if (!fs.existsSync(file)) {
      problems.push(`${path.relative(root, file)} is missing: build with REEDANCE_EDITION=operator first`);
      continue;
    }
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (data.edition !== "operator") problems.push(`${name} bundle was built as "${data.edition}", not operator`);
    lists[name] = data.inputs;
    for (const input of data.inputs) {
      const rule = OPERATOR_FORBIDDEN_INPUTS.find((pattern) => pattern.test(input));
      if (rule) problems.push(`${name} bundle contains ${input} (forbidden by ${rule})`);
    }
  }
  // .rdpack keys, the studio's work-package secret (1.0.57) and the 1.0.55 shared work key.
  const secrets = [];
  for (const [file, least] of [
    ["src/main/crypto/appkey.ts", 2],
    ["src/main/workStudioKey.ts", 2],
    ["src/main/workKey.ts", 1],
  ]) {
    const found = [...new Set(fs.readFileSync(path.join(root, file), "utf8").match(/[0-9a-f]{64}/g) ?? [])];
    if (found.length < least) problems.push(`could not read the key bytes from ${file}`);
    secrets.push(...found);
  }
  const needles = [
    ...secrets.flatMap((hex) => [Buffer.from(hex, "ascii"), Buffer.from(hex, "hex"), Buffer.from(Buffer.from(hex, "hex").toString("base64"), "ascii")]),
    Buffer.from("RDPACK1", "ascii"),
  ];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const bytes = fs.readFileSync(full);
        for (const needle of needles) {
          if (bytes.includes(needle)) problems.push(`${path.relative(root, full)} contains studio key material or pack code (${needle.toString("latin1").slice(0, 12)}…)`);
        }
      }
    }
  };
  if (fs.existsSync(distDir)) walk(distDir);
  return { problems, inputs: lists };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { problems, inputs } = checkOperatorDist();
  if (problems.length) {
    console.error(`✖ operator edition check failed (${problems.length}):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`✓ operator edition check: ${inputs.main?.length ?? 0} main + ${inputs.renderer?.length ?? 0} renderer sources, no studio code or keys`);
}
