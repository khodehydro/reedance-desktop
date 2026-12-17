/**
 * Real ReeView packs for the Android app (docs/interop/REEVIEW_ANDROID_FA.md §12).
 *
 *   FFMPEG=/path/to/ffmpeg npm run fixture:reeview
 *
 * ffmpeg (with libx264 and aac) is only needed to make the clips; it is not a
 * dependency of the studio. Writes `contracts/fixtures/android-packs/reeview/`:
 *
 *   v000001-<sha>.rdpack, v000002-<sha>.rdpack
 *       The lighthouse fixture (contracts/fixtures/reeview-lighthouse.reeview.json,
 *       5 cards) exported through the normal studio pipeline: import → link a
 *       video → store one real MP4 per card → exportReeviewPack. v2 only changes
 *       one Persian translation.
 *   invalid/<case>/v00000N-<sha>.rdpack
 *       One defect each, built from v2 and re-encrypted with the same embedded
 *       enc-main key, so only the stated defect differs.
 *   reeview.v1.json
 *       The reeview.json inside v1, for schema/rule tests without decrypting.
 *   index.json
 *       Every pack (identity, version, sha256, size, entries, installable) and
 *       the acceptance cases: catalog record + installed state → expected app
 *       behaviour, as in ../index.json for songs and ReeTalk.
 *
 * The clips are 160×90, 10 fps H.264 Main + AAC-LC stereo 48 kHz, +faststart:
 * a blue frame with a moving white square. The sound is a tone **only inside
 * each line's time**, a different pitch per line (440 Hz, 550 Hz, 660 Hz …), so
 * playing one sentence on a device must give exactly one tone and silence
 * around it. Packs are deterministic since 1.0.72 (derived nonce, bit-exact
 * clips), so the same sources give the same bytes; commit the output together with index.json. `tests/reeview-fixtures.test.ts`
 * re-checks the committed files against index.json.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.join(__dirname, "..");
const out = path.join(
  repo,
  "contracts",
  "fixtures",
  "android-packs",
  "reeview",
);
const workspace = fs.mkdtempSync(
  path.join(os.tmpdir(), "reedance-reeview-fixtures-"),
);
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const ffmpeg = process.env.FFMPEG || "ffmpeg";

/** Tone frequency of line index i (0-based) in a card. */
export const lineTone = (index: number): number => 440 + 110 * index;

function makeClip(
  file: string,
  durationMs: number,
  lines: { startMs: number; endMs: number }[],
): number {
  const seconds = (durationMs / 1000).toFixed(3);
  const tone = lines
    .map(
      (line, index) =>
        `sin(2*PI*${lineTone(index)}*t)*between(t,${line.startMs / 1000},${line.endMs / 1000})`,
    )
    .join("+");
  const expr = `0.25*(${tone})`;
  execFileSync(
    ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=0x2E70DF:s=160x90:r=10:d=${seconds},drawbox=x='mod(t*40\\,140)':y=35:w=20:h=20:c=white:t=fill`,
      "-f",
      "lavfi",
      "-i",
      `aevalsrc=exprs='${expr}|${expr}':s=48000:d=${seconds}`,
      "-c:v",
      "libx264",
      "-profile:v",
      "main",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryslow",
      "-crf",
      "40",
      "-g",
      "20",
      "-c:a",
      "aac",
      "-b:a",
      "16k",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-movflags",
      "+faststart",
      "-t",
      seconds,
      file,
    ],
    { stdio: "inherit" },
  );
  // The container duration, as MediaMetadataRetriever reports it.
  const probe = spawnSync(ffmpeg, ["-hide_banner", "-i", file], {
    encoding: "utf8",
  });
  const match = /Duration: (\d+):(\d+):(\d+)\.(\d+)/.exec(probe.stderr);
  if (!match) throw new Error(`cannot read the duration of ${file}`);
  return (
    ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) *
      1000 +
    Number(match[4].padEnd(3, "0").slice(0, 3))
  );
}

async function main(): Promise<void> {
  const store = await import("../src/main/reeview");
  const { getAesKey, PACK_KEY_ID } = await import("../src/main/keys");
  const { decryptPack, encryptPack, packFileName } =
    await import("../src/main/crypto/pack");
  const { buildZip, readZipStrict, ZIP_MAX_TOTAL } =
    await import("../src/main/crypto/zip");
  const { inspectPack } = await import("../src/main/packCheck");
  const { sha256Hex } = await import("../src/main/util");
  type ReeviewDraft = import("../src/shared/reeview").ReeviewDraft;
  type PublishedReeview = import("../src/shared/reeview").PublishedReeview;
  const pkg = JSON.parse(
    fs.readFileSync(path.join(repo, "package.json"), "utf8"),
  ) as { version: string };
  const aesKey = getAesKey(PACK_KEY_ID);

  const fixtureFile = path.join(
    repo,
    "contracts",
    "fixtures",
    "reeview-lighthouse.reeview.json",
  );
  const imported = store.importReeviewDraft(fixtureFile);
  const projectId = imported.projectId;
  const film = path.join(workspace, "film.mp4");
  fs.writeFileSync(film, Buffer.alloc(1024 * 1024, 7)); // stands in for the full film: only its identity is used
  let doc = store.linkReeviewVideo(projectId, film);
  const videoKey = doc.video!.key;
  for (const card of doc.draft.cards) {
    const clip = path.join(workspace, `${card.id}.mp4`);
    const relative = card.lines.map((line) => ({
      startMs: line.startMs - card.startMs,
      endMs: line.endMs - card.startMs,
    }));
    const durationMs = makeClip(clip, card.endMs - card.startMs, relative);
    doc = store.storeReeviewClip(projectId, card.id, fs.readFileSync(clip), {
      startMs: card.startMs,
      endMs: card.endMs,
      videoKey,
      durationMs,
      width: 160,
      height: 90,
      videoCodec: "avc1.4d400c",
      audioCodec: "mp4a.40.2",
    });
  }
  const archive = path.join(workspace, "archive");
  const v1 = store.exportReeviewPack(projectId, archive, { access: "free" });
  const edited = structuredClone(doc.draft) as ReeviewDraft;
  edited.cards[0].lines[0].translationFa = `${edited.cards[0].lines[0].translationFa} (ویرایش ۲)`;
  store.saveReeviewDraft(projectId, edited);
  const v2 = store.exportReeviewPack(projectId, archive, { access: "free", versionCode: 2 });

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "invalid"), { recursive: true });
  const rel = (file: string): string =>
    path.relative(out, file).split(path.sep).join("/");
  const copyOut = (source: string): string => {
    const target = path.join(out, path.basename(source));
    fs.copyFileSync(source, target);
    fs.chmodSync(target, 0o644);
    return rel(target);
  };
  const files = { v1: copyOut(v1.packPath), v2: copyOut(v2.packPath) };

  const open = (source: string) =>
    readZipStrict(
      decryptPack(fs.readFileSync(source), aesKey).plaintext,
      ZIP_MAX_TOTAL,
      "reeview",
    );
  const v1Json = open(v1.packPath).files["reeview.json"];
  fs.writeFileSync(path.join(out, "reeview.v1.json"), v1Json);

  /** v2 with one defect, re-sealed with enc-main and named with [nameVersion]. */
  const reseal = (
    name: string,
    nameVersion: number,
    mutate: (files: Map<string, Buffer>, film: PublishedReeview) => void,
  ): string => {
    const zip = open(v2.packPath);
    const contents = new Map<string, Buffer>();
    for (const entry of zip.entries)
      contents.set(entry.name, Buffer.from(zip.files[entry.name]));
    const published = JSON.parse(
      contents.get("reeview.json")!.toString("utf8"),
    ) as PublishedReeview;
    published.contentVersionCode = nameVersion;
    mutate(contents, published);
    contents.set(
      "reeview.json",
      Buffer.from(JSON.stringify(published, null, 2)),
    );
    const entries = [...contents.entries()].map(([entry, data]) => ({
      name: entry as never,
      data,
      compress: entry === "reeview.json",
    }));
    const sealed = encryptPack(
      buildZip(entries, "reeview"),
      "enc-main",
      aesKey,
    );
    const target = path.join(
      out,
      "invalid",
      name,
      packFileName(nameVersion),
    );
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, sealed);
    return rel(target);
  };
  const invalid = {
    versionMismatch: reseal(
      "reeview-version-3-named-4",
      4,
      (_files, published) => {
        published.contentVersionCode = 3;
      },
    ),
    brokenClip: reseal("reeview-broken-clip", 3, (contents) => {
      const clip = contents.get("clip-c-2.mp4")!;
      clip[clip.length - 9] ^= 0x5a; // still an MP4, but not the bytes reeview.json declares
    }),
    lineOutsideClip: reseal(
      "reeview-line-outside-clip",
      3,
      (_files, published) => {
        const card = published.cards[0];
        card.lines[card.lines.length - 1].endMs = card.clip.durationMs + 500;
      },
    ),
    undeclaredClip: reseal("reeview-undeclared-clip", 3, (contents) => {
      contents.set("clip-c-6.mp4", Buffer.from(contents.get("clip-c-5.mp4")!));
    }),
    missingClip: reseal("reeview-missing-clip", 3, (contents) => {
      contents.delete("clip-c-5.mp4");
    }),
  };
  const tampered = Buffer.from(fs.readFileSync(v2.packPath));
  tampered[tampered.length - 40] ^= 0x01;
  const tamperedPath = path.join(
    out,
    "invalid",
    "reeview-tampered",
    packFileName(2),
  );
  fs.mkdirSync(path.dirname(tamperedPath), { recursive: true });
  fs.writeFileSync(tamperedPath, tampered);
  const tamperedFile = rel(tamperedPath);

  const describe = (file: string) => {
    const inspection = inspectPack(
      fs.readFileSync(path.join(out, file)),
      aesKey,
      { fileName: path.posix.basename(file) },
    );
    return {
      file,
      kind: inspection.kind,
      movieId: inspection.contentId,
      language: inspection.language,
      version: inspection.version,
      sha256: inspection.sha256,
      sizeBytes: inspection.sizeBytes,
      entries: inspection.entries,
      installable: inspection.ok,
      ...(inspection.ok ? {} : { problems: inspection.problems }),
    };
  };
  const packs = [
    ...Object.values(files),
    ...Object.values(invalid),
    tamperedFile,
  ].map(describe);
  const meta = (file: string) => packs.find((pack) => pack.file === file)!;
  const named = (file: string): number =>
    Number(/^v0*(\d+)-/.exec(path.posix.basename(file))?.[1] ?? Number.NaN);
  const movieId = imported.projectId;
  const catalog = (file: string, overrides: Record<string, unknown> = {}) => ({
    kind: "reeview",
    movieId,
    language: "en",
    packageVersion: named(file),
    packageSha256: meta(file).sha256,
    packageSizeBytes: meta(file).sizeBytes,
    packageUrl: `https://dl.reedance.ir/reeview/en/${movieId}/${path.posix.basename(file)}`,
    access: "free",
    ...overrides,
  });
  const installed = (file: string) => ({
    file,
    version: meta(file).version,
    sha256: meta(file).sha256,
  });
  const cases = [
    {
      id: "reeview-install-v1",
      installed: null,
      catalog: catalog(files.v1),
      file: files.v1,
      expect: "install",
      button: "download",
    },
    {
      id: "reeview-update-v2",
      installed: installed(files.v1),
      catalog: catalog(files.v2),
      file: files.v2,
      expect: "install",
      button: "update",
    },
    {
      id: "reeview-up-to-date",
      installed: installed(files.v2),
      catalog: catalog(files.v2),
      file: null,
      expect: "no-action",
      button: "none",
    },
    {
      id: "reeview-rollback-v1-after-v2",
      installed: installed(files.v2),
      catalog: catalog(files.v1),
      file: null,
      expect: "refuse",
      button: "none",
      reason: "older than the installed version",
    },
    {
      id: "reeview-same-version-other-hash",
      installed: installed(files.v2),
      catalog: catalog(files.v2, { packageSha256: meta(files.v1).sha256 }),
      file: null,
      expect: "refuse",
      button: "none",
      reason: "same version with a different sha256",
    },
    {
      id: "reeview-wrong-movie-id",
      installed: null,
      catalog: catalog(files.v2, { movieId: "en-another-film" }),
      file: files.v2,
      expect: "reject",
      button: "download",
      reason: "identity",
    },
    {
      id: "reeview-wrong-language",
      installed: null,
      catalog: catalog(files.v2, { language: "es" }),
      file: files.v2,
      expect: "reject",
      button: "download",
      reason: "language",
    },
    {
      id: "reeview-version-differs-from-name",
      installed: installed(files.v2),
      catalog: catalog(invalid.versionMismatch),
      file: invalid.versionMismatch,
      expect: "reject",
      button: "update",
      reason: "file name says v4 but reeview.json says v3",
    },
    {
      id: "reeview-broken-clip",
      installed: installed(files.v2),
      catalog: catalog(invalid.brokenClip),
      file: invalid.brokenClip,
      expect: "reject",
      button: "update",
      reason: "clip-c-2.mp4 bytes do not match clip.sha256",
    },
    {
      id: "reeview-line-outside-clip",
      installed: installed(files.v2),
      catalog: catalog(invalid.lineOutsideClip),
      file: invalid.lineOutsideClip,
      expect: "reject",
      button: "update",
      reason: "a line ends after its clip",
    },
    {
      id: "reeview-undeclared-clip",
      installed: installed(files.v2),
      catalog: catalog(invalid.undeclaredClip),
      file: invalid.undeclaredClip,
      expect: "reject",
      button: "update",
      reason: "clip-c-6.mp4 is in the ZIP but no card declares it",
    },
    {
      id: "reeview-missing-clip",
      installed: installed(files.v2),
      catalog: catalog(invalid.missingClip),
      file: invalid.missingClip,
      expect: "reject",
      button: "update",
      reason: "c-5 declares clip-c-5.mp4 but the ZIP does not hold it",
    },
    {
      id: "reeview-tampered-ciphertext",
      installed: installed(files.v1),
      catalog: catalog(tamperedFile, { packageVersion: 2 }),
      file: tamperedFile,
      expect: "reject",
      button: "update",
      reason: "AES-GCM",
    },
    {
      id: "reeview-catalog-without-hash",
      installed: null,
      catalog: catalog(files.v1, { packageSha256: undefined }),
      file: null,
      expect: "refuse",
      button: "none",
      reason:
        "a ReeView catalog record must pin packageSha256, packageSizeBytes and packageVersion",
    },
    {
      id: "reeview-premium-no-public-link",
      installed: null,
      catalog: catalog(files.v1, { packageUrl: null }),
      file: null,
      expect: "refuse",
      button: "none",
      reason: "premium items have packageUrl null in the public catalog",
    },
  ];
  const index = {
    description:
      "Real Reedance Studio ReeView packs for the Android app (docs/interop/REEVIEW_ANDROID_FA.md). Every pack is encrypted with the embedded enc-main key. " +
      "Plaintext ZIP: reeview.json (deflate) + clip-c-N.mp4 (STORE), nothing else. Clips are 160x90 H.264 Main + AAC-LC stereo 48 kHz; " +
      "each line's time holds one tone (line 1 = 440 Hz, line 2 = 550 Hz, line 3 = 660 Hz, +110 Hz per line) and silence elsewhere, " +
      "so playing one sentence must give exactly one tone. `cases`: given the installed state and the catalog record, `button` is what the app shows " +
      "before downloading and `expect` is the outcome after downloading `file` (install = activate; reject = keep the previous install untouched; " +
      "refuse = never download; no-action = up to date).",
    generatedBy: `Reedance Studio ${pkg.version}`,
    generatedAt: new Date().toISOString(),
    encryptionKeyId: "enc-main",
    source: "contracts/fixtures/reeview-lighthouse.reeview.json",
    lineTonesHz: [440, 550, 660, 770, 880],
    versionRule:
      "reeview.json contentVersionCode, integer 1…2147483647; movieId and targetLanguage fixed across versions; a versioned file name repeats it.",
    packs,
    cases,
  };
  fs.writeFileSync(
    path.join(out, "index.json"),
    `${JSON.stringify(index, null, 2)}\n`,
  );
  fs.rmSync(workspace, { recursive: true, force: true });
  console.log(
    `wrote ${packs.length} packs and ${cases.length} cases to ${path.relative(repo, out)}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
