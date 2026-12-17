/**
 * The pinned container vector in contracts/fixtures/ (1.0.62):
 *
 *   npm run fixture:vector
 *
 * reads `lesson.json` + `audio.wav` and writes, with the test-only pack key of
 * `keys.test.json` (byte-reproducible: since 1.0.72 every pack is):
 *   v000001.rdpack            the encrypted pack (stored ZIP: audio.wav, lesson.json)
 *
 * keys.test.json carries the test pack key and the derived nonce of that pack
 * (testOnly; never a real key). Packs are never signed (1.0.73).
 */
import fs from "node:fs";
import path from "node:path";
import { encryptPack, packFileName, packNonce, sha256Hex } from "../src/main/crypto/pack";
import { buildZip } from "../src/main/crypto/zip";

const fixtures = path.join(__dirname, "..", "contracts", "fixtures");
const keysPath = path.join(fixtures, "keys.test.json");

interface TestKeys {
  testOnly: true;
  encryptionKeyId: string;
  aes256KeyBase64url: string;
  nonceBase64url: string;
}

const keys = JSON.parse(fs.readFileSync(keysPath, "utf8")) as TestKeys;

const lesson = fs.readFileSync(path.join(fixtures, "lesson.json"));
const parsed = JSON.parse(lesson.toString("utf8")) as { release?: { contentVersionCode: number }; access?: unknown };
if (!parsed.access) throw new Error("lesson.json must carry access (every pack does)");
const zip = buildZip([
  { name: "audio.wav", data: fs.readFileSync(path.join(fixtures, "audio.wav")), compress: false },
  { name: "lesson.json", data: lesson, compress: false },
]);
const aesKey = Buffer.from(keys.aes256KeyBase64url, "base64url");
const pack = encryptPack(zip, keys.encryptionKeyId, aesKey);
// keys.test.json keeps the derived nonce as a vector for the nonce rule (docs/CRYPTO.md).
const nonce = packNonce(zip, keys.encryptionKeyId, aesKey);
const nonceAt = 9 + keys.encryptionKeyId.length;
if (!pack.subarray(nonceAt, nonceAt + nonce.length).equals(nonce)) throw new Error("the pack does not carry its derived nonce");
if (keys.nonceBase64url !== nonce.toString("base64url")) {
  keys.nonceBase64url = nonce.toString("base64url");
  fs.writeFileSync(keysPath, `${JSON.stringify(keys, null, 2)}\n`);
}
const sha256 = sha256Hex(pack);
const fileName = packFileName(1);
for (const old of fs.readdirSync(fixtures).filter((name) => name.endsWith(".rdpack"))) fs.rmSync(path.join(fixtures, old));
fs.writeFileSync(path.join(fixtures, fileName), pack);

console.log(`wrote ${fileName} (${pack.length} bytes, sha256 ${sha256})`);
