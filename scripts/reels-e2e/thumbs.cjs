// Prints the reels e2e thumbnails as base64 chunks in notice annotations
// (4 KB per annotation, 10 notices per step): node thumbs.cjs <step 0..3>.
const fs = require("node:fs");
const path = require("node:path");

const dir = path.resolve(__dirname, "../../e2e/reels/out");
const step = Number(process.argv[2] || 0);
const chunks = [];
for (const name of fs.readdirSync(dir).filter((file) => file.startsWith("thumb-")).sort()) {
  const b64 = fs.readFileSync(path.join(dir, name)).toString("base64");
  const parts = Math.ceil(b64.length / 4000);
  for (let index = 0; index < parts; index += 1) chunks.push(`${name} ${index + 1}/${parts}::${b64.slice(index * 4000, (index + 1) * 4000)}`);
}
for (const chunk of chunks.slice(step * 10, step * 10 + 10)) console.log(`::notice title=${chunk}`);
if (step === 0) console.log(`${chunks.length} chunks`);
