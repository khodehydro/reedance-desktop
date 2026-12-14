import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildMediaOffloadIndex, openOffloadPack } from "../src/main/mediaOffloadFixtures";
import { decideUpdate } from "../src/main/packCheck";
import { MEDIA_GROUPS, mediaGroupsOf, offlineFeatures, packStorage, planMediaRestore, removableMedia } from "../src/shared/packMedia";

const repo = path.join(__dirname, "..");
process.env.REEDANCE_CONTRACTS_DIR ??= path.join(repo, "contracts");
const fixtures = path.join(repo, "contracts", "fixtures");
const committed = JSON.parse(fs.readFileSync(path.join(fixtures, "media-offload", "index.json"), "utf8")) as ReturnType<typeof buildMediaOffloadIndex>;

test("the committed media-offload index equals what the reference code computes", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(buildMediaOffloadIndex(fixtures))), committed);
});

test("every pack splits into kept content and removable media that covers all other entries", () => {
  for (const pack of committed.packs) {
    const { content } = openOffloadPack(fixtures, pack);
    assert.ok(
      pack.kept.some((item) => item.path === pack.contentEntry),
      `${pack.key} keeps its content JSON`,
    );
    assert.ok(pack.removable.length > 0, `${pack.key} has removable media`);
    assert.ok(pack.removableBytes > pack.keptBytes, `${pack.key}: media is the bigger part`);
    assert.deepEqual(
      removableMedia(pack.kind, content).map((item) => item.path),
      pack.removable.map((item) => item.path),
    );
  }
  assert.deepEqual(committed.packs.find((pack) => pack.key === "filmV1")?.groups, ["clips"]);
});

test("decideUpdate: same pack with media removed is restore-media, never up-to-date", () => {
  const byName = new Map(committed.update.map((item) => [item.name, item]));
  assert.equal(byName.get("song-same-pack-media-removed")?.expect, "restore-media");
  assert.equal(byName.get("song-same-pack-complete")?.expect, "up-to-date");
  assert.equal(byName.get("song-newer-while-media-removed")?.expect, "update");
  assert.equal(byName.get("song-older-while-media-removed")?.expect, "refuse");
  assert.equal(byName.get("song-same-version-other-hash-media-removed")?.expect, "refuse");
  assert.equal(byName.get("song-simple-name-media-removed")?.expect, "restore-media");
  assert.equal(byName.get("reeview-newer-while-media-removed")?.expect, "update");
  assert.equal(
    decideUpdate({ kind: "song", songId: "x", language: "en", packageVersion: 2 }, { version: 2, sha256: "a".repeat(64), mediaRemoved: true }).action,
    "restore-media",
  );
});

test("planMediaRestore restores only the removed groups of the installed JSON", () => {
  const byName = new Map(committed.restore.map((item) => [item.name, item]));
  assert.deepEqual(byName.get("song-restore-song-audio")?.files, ["audio.wav"]);
  assert.equal(byName.get("song-nothing-removed")?.expect, "nothing-removed");
  assert.equal(byName.get("song-other-hash-refused")?.expect, "refuse");
  assert.equal(byName.get("reeview-restore-all-clips")?.files.length, 5);

  const lesson = JSON.parse(fs.readFileSync(path.join(fixtures, "class.lesson.json"), "utf8")) as unknown;
  const plan = planMediaRestore("song", lesson, { version: 3, sha256: "b".repeat(64), removed: ["class"] }, { version: 3, sha256: "b".repeat(64) });
  assert.equal(plan.action, "restore-media");
  if (plan.action === "restore-media")
    assert.deepEqual(
      plan.files.map((file) => file.path),
      ["class-teacher.mp3", "class-model.mp3"],
    );
});

test("offline features: text always stays, the class needs its tracks and the song", () => {
  const voices = JSON.parse(fs.readFileSync(path.join(fixtures, "voices.lesson.json"), "utf8")) as unknown;
  const lesson = JSON.parse(fs.readFileSync(path.join(fixtures, "class.lesson.json"), "utf8")) as unknown;
  assert.deepEqual(mediaGroupsOf("song", voices), ["song", "voices"]);
  assert.equal(offlineFeatures("song", lesson, ["song"]).classLesson, false);
  assert.equal(offlineFeatures("song", lesson, []).classLesson, true);
  const noVoiceAudio = offlineFeatures("song", voices, ["voices"]);
  assert.equal(noVoiceAudio.voicesAudio, false);
  assert.equal(noVoiceAudio.voicesListenChecks, true);
  assert.equal(offlineFeatures("song", voices, ["song"]).voicesListenChecks, false);
  for (const item of committed.features) assert.equal(item.expect.text, true);
  assert.equal(MEDIA_GROUPS.length, 6);
  assert.deepEqual(removableMedia("song", null), []);
});

test("packStorage splits the extracted sizes the way the Studio export result shows them", () => {
  for (const pack of committed.packs) {
    const { content } = openOffloadPack(fixtures, pack);
    const sizes = Object.fromEntries([...pack.kept, ...pack.removable].map((item) => [item.path, item.bytes]));
    const storage = packStorage(pack.kind, content, sizes);
    assert.equal(storage.keptBytes, pack.keptBytes, pack.key);
    assert.equal(storage.removableBytes, pack.removableBytes, pack.key);
    assert.deepEqual(
      storage.groups.map((item) => item.group),
      pack.groups,
    );
  }
});
