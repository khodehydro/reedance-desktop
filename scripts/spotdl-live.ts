/**
 * The song downloader against the real internet (CI, after scripts/fetch-spotdl.mjs and fetch-ffmpeg.mjs):
 * the app's own runDownload with the bundled yt-dlp.exe + spotdl.exe + deno.exe + ffmpeg.exe, for a YouTube
 * link, a Spotify link and a Persian search, then each file through the song importer's checks (audio
 * sniff, embedded album art). The top download speed is reported: a throttled YouTube shows up there.
 *
 *   node --import tsx scripts/spotdl-live.ts
 *
 * Writes the outcome as GitHub annotations. It exits 1 only when the engine itself is broken (does not
 * start, crashes); a link that fails because of the runner's network or YouTube's bot check on
 * data-centre addresses is reported as a warning, since that says nothing about the user's computer.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-spotdl-live-"));
process.env.REEDANCE_STUDIO_ROOT = path.join(root, "studio");
process.env.REEDANCE_SQL_WASM_DIR = path.resolve("node_modules/sql.js/dist");

// A Persian search too: spotDL echoes the query and logs the song names, so the run proves that Persian
// text reaches the app intact through the Windows pipe (the progress list shows those names).
const PERSIAN = "محسن چاوشی - امیر بی گزند";
const LINKS = ["https://youtu.be/dQw4w9WgXcQ", "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT", PERSIAN];
const ENVIRONMENT = new Set(["network", "bot-check", "rate-limit", "age-restricted", "unavailable", "not-found"]);

/** Non-ASCII as \\uXXXX, so what the app received is visible exactly, whatever the log viewer does. */
function escaped(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function note(level: "notice" | "warning" | "error", text: string): void {
  console.log(`::${level}::${text.replace(/\r?\n/g, " | ").slice(0, 3500)}`);
}

async function main(): Promise<number> {
  const { openDatabase, closeDatabase } = await import("../src/main/db");
  const { downloaderStatus, runDownload } = await import("../src/main/songDownload");
  const { parseDownloadLink } = await import("../src/shared/songDownload");
  const { sniffAudio } = await import("../src/main/media");
  const { findEmbeddedCover } = await import("../src/main/embeddedCover");
  await openDatabase();
  const status = downloaderStatus();
  console.log(JSON.stringify(status, null, 2));
  if (!status.ready) {
    note("error", `downloader not ready: ${status.problems.map((problem) => problem.en).join(" ")}`);
    return 1;
  }
  let broken = 0;
  for (const link of LINKS) {
    const started = Date.now();
    const received = new Set<string>();
    let topSpeed = 0;
    const result = await runDownload([parseDownloadLink(link)], {
      folder: path.join(root, "songs"),
      onProgress: (progress) => {
        if (progress.message) received.add(progress.message);
        for (const song of progress.songs) {
          received.add(song.name);
          topSpeed = Math.max(topSpeed, song.speed ?? 0);
        }
      },
    });
    for (const failure of result.failures) received.add(failure.detail);
    for (const file of result.files) received.add(file.name);
    const texts = [...received];
    const mangled = texts.filter((text) => text.includes("\ufffd"));
    if (mangled.length) {
      note("error", `text from the engine arrived mangled (U+FFFD): ${mangled.map(escaped).join(" | ")}`);
      broken += 1;
    } else if (texts.some((text) => /[^\x00-\x7f]/.test(text))) {
      note(
        "notice",
        `non-ASCII text from the engine arrived intact: ${texts
          .filter((text) => /[^\x00-\x7f]/.test(text))
          .map(escaped)
          .join(" | ")
          .slice(0, 1500)}`,
      );
    }
    if (link === PERSIAN && !texts.some((text) => text.includes(PERSIAN)))
      note("warning", `the Persian query was not echoed back intact: ${texts.map(escaped).join(" | ").slice(0, 1500)}`);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(JSON.stringify(result, null, 2));
    for (const file of result.files) {
      const bytes = fs.readFileSync(file.path);
      let sniffed: "mp3" | "m4a" | "wav" | null = null;
      try {
        sniffed = sniffAudio(bytes, file.name);
      } catch (error) {
        console.log(`importer refused ${file.name}: ${(error as Error).message}`);
      }
      const cover = sniffed ? findEmbeddedCover(bytes, sniffed) : null;
      const line = `live download OK in ${seconds}s (top speed ${(topSpeed / 1024 / 1024).toFixed(2)} MB/s): ${escaped(link)} -> "${escaped(file.name)}" ${file.bytes} bytes, tags ${file.tagged ? "written" : "NOT written"}, importer sees ${sniffed ?? "NOT AUDIO"}, album art ${cover ? `${cover.declaredMime} ${cover.data.length} bytes` : "none"}`;
      if (!sniffed) {
        note("error", line);
        broken += 1;
      } else if (!file.tagged || !cover) note("warning", line);
      else note("notice", line);
    }
    for (const failure of result.failures) {
      const line = `live download of ${link} failed (${failure.code}) after ${seconds}s: ${failure.messageEn} — ${failure.detail}`;
      if (ENVIRONMENT.has(failure.code)) note("warning", line);
      else {
        note("error", line);
        broken += 1;
      }
    }
    if (!result.files.length && !result.failures.length) {
      note("error", `live download of ${link}: no file and no reason`);
      broken += 1;
    }
  }
  closeDatabase();
  return broken ? 1 : 0;
}

main()
  .then((code) => {
    fs.rmSync(root, { recursive: true, force: true });
    process.exit(code);
  })
  .catch((error: Error) => {
    note("error", `spotdl live check crashed: ${error.stack ?? error.message}`);
    process.exit(1);
  });
