import assert from "node:assert/strict";
import test from "node:test";
import { lrclibUserAgent, searchLrclib, type LrclibFetch } from "../src/main/lrclib";

/** 1.0.42: the LRCLIB client (no network: a fake transport records every request). */

function fake(routes: (url: URL) => { status: number; body?: unknown; headers?: Record<string, string> }): { fetch: LrclibFetch; calls: { url: URL; headers: Record<string, string> }[] } {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      const parsed = new URL(url);
      calls.push({ url: parsed, headers: init.headers });
      const answer = routes(parsed);
      return new Response(answer.body === undefined ? "" : JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json", ...(answer.headers ?? {}) } });
    },
  };
}

const record = (id: number, duration: number, synced: boolean, extra: object = {}) => ({
  id,
  name: `Song ${id}`,
  trackName: `Song ${id}`,
  artistName: "Artist",
  albumName: "Album",
  duration,
  instrumental: false,
  plainLyrics: "a\nb",
  syncedLyrics: synced ? "[00:01.00] a\n[00:02.00] b" : null,
  lyricsfile: "version: '1.0'",
  ...extra,
});

test("signature lookup first, then search; identified client; synced and closest duration first; no duplicates", async () => {
  const transport = fake((url) =>
    url.pathname === "/api/get"
      ? { status: 200, body: record(1, 201, true) }
      : { status: 200, body: [record(1, 201, true), record(2, 200, false), record(3, 260, true), record(4, 199.6, true)] },
  );
  const found = await searchLrclib({ trackName: "  Rare ", artistName: "Selena  Gomez", durationSec: 200.4 }, { version: "1.0.42", fetch: transport.fetch });
  assert.deepEqual(found.map((item) => item.id), [4, 1, 3, 2]);
  assert.equal(transport.calls.length, 2, "sequential, no extra requests when something was found");
  const [get, search] = transport.calls;
  assert.equal(get.url.pathname, "/api/get");
  assert.equal(get.url.searchParams.get("track_name"), "Rare");
  assert.equal(get.url.searchParams.get("artist_name"), "Selena Gomez");
  assert.equal(get.url.searchParams.get("duration"), "200");
  assert.equal(get.url.searchParams.has("album_name"), false, "empty fields are not sent");
  assert.equal(search.url.pathname, "/api/search");
  assert.equal(get.headers["User-Agent"], lrclibUserAgent("1.0.42"));
  assert.match(get.headers["User-Agent"], /^Reedance Studio 1\.0\.42 \(https:\/\/github\.com\//);
  assert.deepEqual(found[3], { id: 2, trackName: "Song 2", artistName: "Artist", albumName: "Album", durationSec: 200, instrumental: false, hasPlainLyrics: true, syncedLyrics: null });
  assert.ok(!("lyricsfile" in found[0]), "only the fields the studio uses");
});

test("not found by signature or fields: one free-text search; nothing anywhere = empty list", async () => {
  const transport = fake((url) => (url.searchParams.has("q") ? { status: 200, body: [record(9, 180, true)] } : url.pathname === "/api/get" ? { status: 404, body: { name: "TrackNotFound" } } : { status: 200, body: [] }));
  const found = await searchLrclib({ trackName: "Rare", artistName: "Selena Gomez", durationSec: 180 }, { version: "1", fetch: transport.fetch });
  assert.deepEqual(found.map((item) => item.id), [9]);
  assert.equal(transport.calls[2].url.searchParams.get("q"), "Rare Selena Gomez");
  const none = fake(() => ({ status: 200, body: [] }));
  assert.deepEqual(await searchLrclib({ trackName: "x" }, { version: "1", fetch: none.fetch }), []);
  assert.equal(none.calls[0].url.pathname, "/api/search", "no signature lookup without artist and duration");
});

test("rate limits, errors and bad input are readable and never retried", async () => {
  const limited = fake(() => ({ status: 429, body: { name: "RateLimitExceeded" }, headers: { "retry-after": "17" } }));
  await assert.rejects(searchLrclib({ trackName: "Rare" }, { version: "1", fetch: limited.fetch }), /wait 17 s/);
  assert.equal(limited.calls.length, 1);
  const broken = fake(() => ({ status: 500, body: { name: "UnknownError" } }));
  await assert.rejects(searchLrclib({ trackName: "Rare" }, { version: "1", fetch: broken.fetch }), /answered 500/);
  const offline: LrclibFetch = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(searchLrclib({ trackName: "Rare" }, { version: "1", fetch: offline }), /not reachable/);
  await assert.rejects(searchLrclib({ trackName: "   " }, { version: "1", fetch: offline }), /track name is required/);
  await assert.rejects(searchLrclib({ trackName: "x".repeat(201) }, { version: "1", fetch: offline }), /too long/);
});
