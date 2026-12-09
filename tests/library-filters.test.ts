import test from "node:test";
import assert from "node:assert/strict";
import { artistKey, facetOf, facetOptions, seasonLabel, seasonOf } from "../src/renderer/libraryScope";
import { nextZoomLevel, zoomKeyAction, ZOOM_MAX, ZOOM_MIN, type ZoomKeyInput } from "../src/main/zoom";
import type { ProjectSummary } from "../src/shared/types";

type Row = Pick<ProjectSummary, "kind" | "songId" | "artist" | "categoryId">;
const song = (songId: string, artist: string): Row => ({ kind: "song", songId, artist });
const talk = (songId: string, categoryId?: string): Row => ({ kind: "reetalk", songId, artist: "", categoryId });

test("songs filter by artist: spelling and spaces do not split one artist", () => {
  const rows = [song("a", "Billie Eilish"), song("b", "billie  eilish"), song("c", "Billie Eilish"), song("d", "JVKE"), song("e", ""), talk("en-t01-s01")];
  const options = facetOptions(rows, "song");
  assert.deepEqual(
    options.map((option) => [option.value, option.label, option.count]),
    [
      ["billie eilish", "Billie Eilish", 3],
      ["jvke", "JVKE", 1],
      ["?", "?", 1],
    ],
  );
  assert.equal(facetOf(rows[1] as ProjectSummary), "billie eilish");
  assert.equal(artistKey("  The   Weeknd "), "the weeknd");
});

test("ReeTalk filters by season (t01, t02 …) in order, with the categories as a hint", () => {
  const rows = [talk("en-t02-s01", "food"), talk("en-t01-s02", "travel"), talk("en-t01-s01", "travel"), talk("en-t10-s01"), talk("odd-id")];
  const options = facetOptions(rows, "reetalk");
  assert.deepEqual(
    options.map((option) => [option.value, option.count, option.hint]),
    [
      ["t01", 2, "travel"],
      ["t02", 1, "food"],
      ["t10", 1, undefined],
      ["?", 1, undefined],
    ],
  );
  assert.equal(seasonOf({ songId: "tr-t03-s09" }), "t03");
  assert.equal(seasonOf({ songId: "song-x" }), null);
  assert.equal(seasonLabel("t03", "en"), "Season 3");
  assert.equal(seasonLabel("t03", "fa"), "فصل ۳");
});

const key = (code: string, extra: Partial<ZoomKeyInput> = {}): ZoomKeyInput => ({ type: "keyDown", key: "", code, control: true, meta: false, alt: false, ...extra });

test("Ctrl+= zooms in like Ctrl++ (the menu role only knew Ctrl+Shift+=)", () => {
  assert.equal(zoomKeyAction(key("Equal", { key: "=" }), false), "in");
  assert.equal(zoomKeyAction(key("Equal", { key: "+" }), false), "in");
  assert.equal(zoomKeyAction(key("NumpadAdd"), false), "in");
  assert.equal(zoomKeyAction(key("Minus"), false), "out");
  assert.equal(zoomKeyAction(key("NumpadSubtract"), false), "out");
  assert.equal(zoomKeyAction(key("Digit0"), false), "reset");
  // Persian layout: the physical key still counts.
  assert.equal(zoomKeyAction(key("Equal", { key: "=" }), false), "in");
  assert.equal(zoomKeyAction(key("Equal", { control: false }), false), null, "without Ctrl the timeline keeps + and -");
  assert.equal(zoomKeyAction(key("Equal", { type: "keyUp" }), false), null);
  assert.equal(zoomKeyAction(key("Equal", { alt: true }), false), null);
  assert.equal(zoomKeyAction(key("Equal", { control: false, meta: true }), true), "in", "Cmd on macOS");
  assert.equal(zoomKeyAction(key("KeyZ"), false), null);
});

test("zoom steps by half a level and stays in range", () => {
  assert.equal(nextZoomLevel(0, "in"), 0.5);
  assert.equal(nextZoomLevel(0.5, "out"), 0);
  assert.equal(nextZoomLevel(ZOOM_MAX, "in"), ZOOM_MAX);
  assert.equal(nextZoomLevel(ZOOM_MIN, "out"), ZOOM_MIN);
  assert.equal(nextZoomLevel(2.5, "reset"), 0);
});
