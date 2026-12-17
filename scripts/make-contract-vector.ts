/**
 * The pinned container vector in contracts/fixtures/ (1.0.62):
 *
 *   npm run fixture:vector
 *
 * reads `lesson.json` + `audio.wav` and writes, with the test-only keys of
 * `keys.test.json` (byte-reproducible: since 1.0.72 every pack is):
 *   v000001.rdpack            the encrypted pack (stored ZIP: audio.wav, lesson.json)
 *   manifest-payload.json     the legacy manifest payload pointing at that pack
 *   latest.json               that payload signed with sig-test-v1
 *
 * keys.test.json carries the test signing seed (testOnly; never a real key).
 * Run with `--new-signing-key` once to create it; Android reads the public key
 * from the same file, so copy the whole fixture set together.
 */
import fs from "node:fs";
import path from "node:path";
import { encryptPack, packFileName, packNonce, sha256Hex } from "../src/main/crypto/pack";
import { ed25519PrivateKeyFromSeed, ed25519PublicKeyRaw, generateSigningKeyPair, signManifest } from "../src/main/crypto/sign";
import { buildZip } from "../src/main/crypto/zip";

const fixtures = path.join(__dirname, "..", "contracts", "fixtures");
const keysPath = path.join(fixtures, "keys.test.json");

interface TestKeys {
  testOnly: true;
  encryptionKeyId: string;
  aes256KeyBase64url: string;
  nonceBase64url: string;
  signatureKeyId: string;
  ed25519PublicKeyBase64url: string;
  ed25519SeedBase64url?: string;
}

const keys = JSON.parse(fs.readFileSync(keysPath, "utf8")) as TestKeys;
if (process.argv.includes("--new-signing-key")) {
  const pair = generateSigningKeyPair();
  keys.ed25519SeedBase64url = pair.seed.toString("base64url");
  keys.ed25519PublicKeyBase64url = pair.publicRaw.toString("base64url");
  fs.writeFileSync(keysPath, `${JSON.stringify(keys, null, 2)}\n`);
}
if (!keys.ed25519SeedBase64url) throw new Error("keys.test.json has no test signing seed: run once with --new-signing-key");
const signingKey = ed25519PrivateKeyFromSeed(Buffer.from(keys.ed25519SeedBase64url, "base64url"));
if (ed25519PublicKeyRaw(signingKey).toString("base64url") !== keys.ed25519PublicKeyBase64url) {
  throw new Error("keys.test.json: the signing seed does not match the public key");
}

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

const payloadPath = path.join(fixtures, "manifest-payload.json");
const payload = JSON.parse(fs.readFileSync(payloadPath, "utf8")) as { package: { fileName: string; sizeBytes: number; sha256: string; encryptionKeyId: string } };
payload.package = { fileName, sizeBytes: pack.length, sha256, encryptionKeyId: keys.encryptionKeyId };
const payloadBytes = Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, "utf8");
fs.writeFileSync(payloadPath, payloadBytes);
const envelope = signManifest(payloadBytes, keys.signatureKeyId, signingKey);
fs.writeFileSync(path.join(fixtures, "latest.json"), `${JSON.stringify(envelope, null, 2)}\n`);
console.log(`wrote ${fileName} (${pack.length} bytes), manifest-payload.json, latest.json`);
