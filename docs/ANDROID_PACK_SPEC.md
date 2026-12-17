# Reedance `.rdpack` Specification — Android App Readme

This document is the complete contract for reading **Reedance Studio `.rdpack` release packs**.
The Android app is the **only** program allowed to read these files. Implement exactly what
this document describes; the reference implementation is the TypeScript code in this
repository (`src/main/crypto/pack.ts`, `src/main/crypto/zip.ts`, `src/main/crypto/sign.ts`,
`src/main/exporter.ts`).

## 1. Embedded key material (embed these exact bytes in the app)

The keys are **fixed distribution material**, not operator secrets. They are embedded in the
Studio binary and must be embedded in the Android app. The operator never sees or manages them.

| Field | Value |
| --- | --- |
| Encryption key id | `enc-main` |
| AES-256 pack key, hex (32 bytes) | `54a096a2fab980c58aae27f6b92e2716ea5c55ad8de1644c37fc4717ed0f2000` |
| AES-256 pack key, base64url | `VKCWovq5gMWKrif2uS4nFupcVa2N4WRMN_xHF-0PIAA` |
| Signing key id | `sig-studio-embedded` |
| Ed25519 signing seed, hex (32 bytes) | `ab3c2e1b621c98e4332415775a66b514970617c33d06d1e94dc5f2dd7e77ae5f` |
| Ed25519 signing seed, base64url | `qzwuG2IcmOQzJBV3Wma1FJcGF8M9BtHpTcXy3X53rl8` |
| Ed25519 raw public key, hex (32 bytes) | `a5ee7bee7a114353c169baf6a50ae3ceb25002418a71632ecf2b012e84ebd4e3` |
| Ed25519 raw public key, base64url | `pe577noRQ1PBabr2pQrjzrJQAkGKcWMuzysBLoTr1OM` |

**Ed25519 key construction (RFC 8410):**

- Private key = PKCS#8 DER: prefix bytes `30 2e 02 01 00 30 05 06 03 2b 65 70 04 22 04 20`
  followed by the 32-byte seed above.
- Public key = the raw 32 bytes listed above. It is exactly the last 32 bytes of the SPKI DER
  of the public key (verified: `der[-32:] === a5ee7bee...`).
- Verify with the raw 32-byte public key; do **not** use a DER/SPKI wrapper unless you strip it
  to the last 32 bytes.

If a pack header carries any key id other than `enc-main`, or the manifest carries any signing
key id other than `sig-studio-embedded`, reject the file with an error — do not attempt to
decrypt.

## 2. `.rdpack` container — `RDPACK1` v1

A pack is a raw byte sequence (not a file extension trick — the file is exactly these bytes):

```
offset 0..8       magic   "RDPACK1\0" (ASCII, 8 bytes)
offset 8          L       uint8, length of the keyId string, 1..32
offset 9..9+L     keyId   ASCII, matches ^enc-[a-z0-9-]+$
offset 9+L..21+L  nonce   12 bytes, derived from the content (Studio 1.0.72, see below)
offset 21+L..29+L plen    uint64 big-endian, length of the ZIP plaintext (1 .. 256 MiB)
offset 29+L..29+L+plen   AES-256-GCM ciphertext of the ZIP plaintext
offset ...              16-byte GCM tag
```

Decryption (`aes-256-gcm`, key = the 32-byte pack key above, nonce = from the header):

1. Read the header as above; validate the magic, `L`, the `keyId` pattern, and the length
   constraints. The total file size must be exactly `headerLength + plen + 16`.
2. **The header bytes (everything before the ciphertext) are the AAD** — pass them verbatim as
   additional authenticated data. No re-serialization, no padding, no extra fields.
3. Decrypt and verify the GCM tag. Any mismatch (wrong key, tampering, corrupt file) must fail.
4. The result is the ZIP plaintext described in §3.

**Deterministic packs (Studio 1.0.72).** The nonce is
`HMAC-SHA256(key, "reedance-pack/1/nonce\0" ‖ keyId (ASCII) ‖ 0x00 ‖ uint64BE(plen) ‖ zip)[0:12]`,
so the same ZIP always gives the same pack, on every computer, and any change of content gives
another nonce (never reused for different plaintext). Nothing in a pack depends on time, chance
or the machine (fixed ZIP times and entry order, no `releasedAt`, bit-exact ReeView clips). The
reader needs no change: it takes the nonce from the header as before. Vector:
`contracts/fixtures/keys.test.json` (`nonceBase64url`) with `contracts/fixtures/v000001.rdpack`.

Constraints: plaintext length `1 .. 268 435 456` (256 MiB); no other versions exist in v1.

## 3. ZIP plaintext inside the pack

The plaintext is a **ZIP archive** with strict rules:

- Flat entry names at the root, ASCII, matching `^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$`.
- Entries only: `STORE` (level 0) or `DEFLATE` level **9** (maximum). Every real entry is
  packed at maximum DEFLATE.
- **No** ZIP64, no data descriptors, no extra fields, no encryption, no duplicate entries.
- **2..10 entries** total, in this exact shape:

| Entry name | Required | Content |
| --- | --- | --- |
| `lesson.json` | always | The lesson document (JSON, UTF-8, ≤ 4 MiB). See §4. |
| `audio.mp3` / `audio.m4a` / `audio.wav` | always | The song audio, exactly the bytes the operator imported (hash-checked at export time). |
| `cover.jpg` / `cover.png` / `cover.webp` | optional | The cover image. |
| `story.mp3` / `story.m4a` / `story.wav` | optional | The story/narration audio. **Some songs have no story** — the entry may be absent. |
| `voice-v-1.mp3` … `voice-v-6.(mp3\|m4a\|wav)` | with `voices` | One teacher-voice file per box of `voices` (at most six, each at most once); an unknown `voice-…` name is refused. |

Extraction must be memory-safe: enforce a total budget of 252 MiB and per-entry checks; reject
any name containing `/`, `\` or `..`.

## 4. `lesson.json` (schema v1)

The lesson JSON carries `schemaVersion: 1` plus the song content (lyrics, translations, token
glosses, vocabulary, questions, and the `media` block). The `media` block references the
audio by `sha256` and duration:

- `media.audio`: `{ path, mimeType, durationMs, sha256 }` — corresponds to the `audio.*` entry.
- `media.storyAudio` (optional): `{ path, mimeType, durationMs 1..86400000, sha256 }` —
  corresponds to the `story.*` entry. When this key is absent, the song has no story.

If `storyAudio` is present, verify its `sha256` against the extracted `story.*` bytes.

- `release` (required, `contracts/lesson-release.fragment.json`):
  `{ contentVersionCode: 1..2147483647, displayVersion: "x.y.z" }`, no other keys (1.0.72: no
  `releasedAt` — a date would make packs differ). `contentVersionCode` is chosen by the owner in
  Studio, equals the `v<code>` of a versioned file name and the catalog `packageVersion`, and is
  the number the app compares with the installed version.
- `highlights` (optional, Studio 1.0.26, `contracts/lesson-highlights.fragment.json`): always
  written by Studio 1.0.31+ when the song has a selection. Key words of
  `highlights.vocabulary` are drawn bold in song-language lyric lines (by token `lexemeId`).
- `voices` (optional, Studio 1.0.48, `contracts/lesson-voices.fragment.json`): the song's teacher
  voices — 1–6 boxes, each with its own audio entry `voice-v-N.*` (`sha256`, `durationMs`) and 1–3
  in-box checks (choice, listen, true/false, blank, match, order). Always written when complete.
  Full contract and player behaviour: `docs/interop/SONG_VOICES_FA.md`. There is no `class` key
  (the song class was removed in Studio 1.0.67; a lesson carrying `class` is invalid).
- `story.pages[].lines[].words[].lexemeId` (optional, Studio 1.0.30,
  `contracts/lesson-story-words.fragment.json`): present only on a story word borrowed from the
  song (the card exists and is linked from a song-language lyric token); always written by
  Studio 1.0.31+. The app draws such words bold. Android ≤ 0.1.6 rejects it.
- `access` (**required** since Studio 1.0.62; added in 1.0.59, `contracts/lesson-access.fragment.json`):
  exactly `{ "tier": "free" | "premium" }`, no other keys, at the root of `lesson.json` (and of
  ReeTalk `dialogue.json` and ReeView `reeview.json`). Chosen by the owner at the final export and
  always written; a pack without it is refused (`access is missing: every pack carries access.tier
  (free or premium)`). `premium` equals catalog `access: "paid"`. A premium pack
  locks completely (lesson, audio, story, voices, words, review cards, bookmarks) while
  the user's subscription is not active, offline too, judged from a server-signed entitlement
  stored on the device. Full contract, Kotlin port and server side:
  `docs/interop/PREMIUM_ACCESS_ANDROID_FA.md`; reference `src/shared/access.ts`,
  `src/shared/entitlement.ts`; fixtures `contracts/fixtures/access-packs/`,
  `contracts/fixtures/entitlement/vectors.json`.
- Practice v2 (optional, Studio 1.0.61, `contracts/lesson-practice.fragment.json`): `listen`
  `{ lineIds: 1–4 consecutive song-language line ids, startMs, endMs }` on a choice / order /
  typing question (the exact part of the song the question plays; the times always equal the
  lyric timing), `type: "speak"` questions, `extraChunks` (wrong pieces) and `chunksLanguage`
  (`"fa"` = build the Persian meaning) on order questions, root `gapFill` (per level the hidden
  token indices of each line and its wrong choices) and root `echo` (`lineIds` of "listen and
  say"). Always written when authored (no setting since 1.0.62). A song-language order question
  always carries `translationFa`. The app generates no question, gap or echo line of its own. Full contract and the
  Android changes: `docs/interop/ANDROID_PACKS_HANDOFF_FA.md` part B; reference
  `src/shared/practice.ts`; golden sample `contracts/fixtures/practice-v2.lesson.json`.
- Golden sample of a Studio 1.0.31 lesson: `contracts/fixtures/android-0.1.7-sample.lesson.json`.

## 5. `latest.json` manifest — legacy only (songs ≤ 1.0.27, ReeTalk ≤ 1.0.33)

**Studio 1.0.34+ writes no manifest for either kind.** The version is inside the pack (song
`lesson.json` `release.contentVersionCode`, ReeTalk `dialogue.json` `contentVersionCode`,
integer 1…2147483647) and the file name repeats it; identity (`songId` / `dialogueId`),
`targetLanguage` and ReeTalk `categoryId` never change across versions. ReeTalk ids match
`^[a-z]{2}-t[0-9]{2}-s[0-9]{2}$` and start with the dialogue language. The catalog
(`/api/catalog/v1`) carries `packageVersion` (the same number the owner gave the pack; no
`packageSha256`, `packageSizeBytes` only for progress). App rules (reference implementation
`src/main/packCheck.ts`): no install → download; `packageVersion` higher than the installed
version → update button; equal → up to date; lower → nothing (no rollback); after download,
every identity field and the version inside the pack must equal the catalog record, otherwise
keep the previous install. Real packs and expected outcomes:
`contracts/fixtures/android-packs/index.json`.

**Access (Studio 1.0.62):** every pack carries `access` and every catalog record must carry the
same value (`premium` = `paid`); a missing or different catalog value refuses the install
(`the catalog record has no access; …` / `access in the pack is premium (paid) but the catalog says free`). After install only the tier
recorded at install time counts (a later catalog change does not unlock or lock an installed pack;
a changed tier ships as a new version). Real packs (including three refused ones) and 11 catalog cases:
`contracts/fixtures/access-packs/index.json`.


**Songs (Studio 1.0.28+) have no manifest:** the release is the `.rdpack` alone (plus a readable
`cover.*` next to it for the catalog image link). The app installs it from the catalog
`packageUrl`: download with a size cap, check the file name pattern of §6, decrypt (GCM
authenticates the bytes), validate `lesson.json` and the sha256 of every entry it declares, check
`songId` / `targetLanguage` against the catalog item, and require `release.contentVersionCode`
to equal `packageVersion` and be greater than the installed one. Full Android brief:
`docs/prompts/ANDROID_PACK_ONLY_SONGS_PROMPT_FA.md`.

Nothing released ever used a manifest; the signed `latest.json` format below is kept only as the
contract vector of `sign.ts` (`contracts/fixtures/latest.json`).

Envelope shape (exactly three keys):

```json
{
  "signatureKeyId": "sig-studio-embedded",
  "payload": "<base64url, no padding: the UTF-8 JSON payload bytes>",
  "signature": "<base64url, no padding: 64-byte Ed25519 signature>"
}
```

Signature computation — sign over exactly these concatenated bytes:

```
UTF8("REEDANCE-MANIFEST-V1\n")  ||  UTF8(signatureKeyId)  ||  UTF8("\n")  ||  payloadBytes
```

Verify with the raw 32-byte public key from §1. Constraints: payload ≤ 16 KiB, envelope
≤ 32 KiB, signature exactly 64 bytes. Any failure → reject the manifest (and therefore the
release) with an error.

Payload fields the app may consume: `manifestVersion: 1`, `songId`, `targetLanguage`,
`contentVersionCode`, `displayVersion`, `containerVersion: 1`, `lessonSchemaVersion: 1`,
`releasedAt`, and `package: { fileName, sizeBytes, sha256, encryptionKeyId }`. The
`package.sha256` must match the hash of the whole `.rdpack` file bytes.

**Removable media (Studio 1.0.60):** the app may delete the media files of an installed pack
(song `audio.*`, `story.*`, `voice-v-*.*`; ReeTalk `audio.*`; ReeView `clip-c-*.mp4`)
to free storage while the content JSON and cover stay, and every word, mark, review card and
result keyed by it is untouched. No format change: each media file is a separate entry with its
`sha256` in the content JSON. With media removed, the same version in the catalog is
`restore-media` (not up to date): the same pack is downloaded (deterministic: the same version is
the same file), and only the removed files are put back, each checked against the installed JSON;
a higher version is a normal update. Reference `src/shared/packMedia.ts`, `decideUpdate` in
`src/main/packCheck.ts`; cases `contracts/fixtures/media-offload/index.json`; Android guide
`docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md`.

## 6. File naming

Packs are named `v<versionCode padded to 6 digits>.rdpack` (Studio 1.0.72), e.g.
`v000003.rdpack`. Multiple versions of one song may exist side by side; the highest `v<code>` is
the newest. The code in the name must equal the version inside the pack. The old
`v000001-<sha256>.rdpack` shape is not a pack name any more.

**Simple names (Studio 1.0.35):** a hosted pack may also be called e.g. `01.rdpack`
(`^[a-z0-9][a-z0-9_-]{0,63}\.rdpack$`, not starting with `v` + digit). Such a name means nothing:
the version comes from inside the pack. Contract: `docs/interop/PACK_FILE_NAMES_FA.md`; reference
`src/shared/packNames.ts`; Android brief `docs/prompts/ANDROID_SIMPLE_PACK_NAMES_PROMPT_FA.md`.

## 7. Acceptance checklist (test your implementation against this)

1. Embed the exact key bytes from §1 — a wrong byte must break decryption.
2. Parse and decrypt a real `.rdpack` with the header as AAD; a tampered byte anywhere must
   fail with a GCM error.
3. A pack whose header `keyId` is not `enc-main` is rejected.
4. A manifest whose `signatureKeyId` is not `sig-studio-embedded`, or whose signature does not
   verify against the embedded public key, is rejected.
5. Extract all entries; `lesson.json` validates, `media.audio.sha256` matches the `audio.*`
   entry, and `media.storyAudio.sha256` matches the `story.*` entry **when present**.
6. A song without story audio still opens and shows no story section.

## 8. Reference in this repository

- `src/main/crypto/pack.ts` — container encode/decode (authoritative byte layout).
- `src/main/crypto/zip.ts` — ZIP plaintext rules.
- `src/main/crypto/sign.ts` — Ed25519 manifest signing/verification.
- `src/main/crypto/appkey.ts` — the embedded constants in code.
- `src/main/exporter.ts` — how a pack is produced end to end.
- `tests/handoff.test.ts`, `tests/pack.test.ts`, `tests/story-audio.test.ts` — worked examples
  and fixtures (`contracts/fixtures/*.rdpack`).
- `docs/CRYPTO.md` — the architecture rationale (Persian).
