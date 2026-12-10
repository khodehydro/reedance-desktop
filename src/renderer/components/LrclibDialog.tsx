import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { LrclibRecord, LyricSyncLoad } from "@shared/types";
import { LOW_SYNC_CONFIDENCE } from "@shared/lyricsync";
import { parseLrc, planLrcSync } from "@shared/lrc";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatMs } from "../format";
import { Badge, Button, Callout, Modal, TextInput } from "./ui";

/** Within this many seconds of the audio, a record is probably the same recording. */
const SAME_RECORDING_SEC = 2;

function minutes(seconds: number | null): string {
  if (seconds === null) return "—";
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * LRCLIB (1.0.42): search synced lyrics online, pair their timestamps with
 * the song's own lines and apply them as imported, unconfirmed timings.
 * The LRC text is only used to find the right line — it never enters the
 * project.
 */
export function LrclibDialog({
  open,
  title,
  artist,
  durationMs,
  lines,
  onClose,
  onApply,
}: {
  open: boolean;
  title: string;
  artist: string;
  durationMs: number;
  lines: readonly { id: string; text: string }[];
  onClose: () => void;
  /** true = applied (the dialog closes). */
  onApply: (loaded: LyricSyncLoad) => boolean;
}): React.ReactElement | null {
  const { t } = useLang();
  const [trackName, setTrackName] = useState(title);
  const [artistName, setArtistName] = useState(artist);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<LrclibRecord[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const audioSec = durationMs > 0 ? durationMs / 1000 : null;

  const search = useCallback(
    async (track: string, singer: string) => {
      if (!track.trim()) return;
      setBusy(true);
      setError(null);
      try {
        const found = await api.marks.searchLrclib({ trackName: track, artistName: singer, durationSec: audioSec });
        setResults(found);
        setSelectedId(found.find((record) => record.syncedLyrics)?.id ?? null);
      } catch (caught) {
        const raw = caught instanceof Error ? caught.message : String(caught);
        setError(raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
        setResults(null);
      } finally {
        setBusy(false);
      }
    },
    [audioSec],
  );

  // Opening the dialog is the request: search right away with the song's title and artist.
  useEffect(() => {
    if (!open) return;
    setTrackName(title);
    setArtistName(artist);
    setResults(null);
    setSelectedId(null);
    setError(null);
    void search(title, artist);
  }, [open, title, artist, search]);

  const selected = results?.find((record) => record.id === selectedId) ?? null;
  const plan = useMemo(
    () => (selected?.syncedLyrics ? planLrcSync(parseLrc(selected.syncedLyrics), { lines }, { durationMs, source: "lrclib" }) : null),
    [selected, lines, durationMs],
  );
  const byLine = useMemo(() => new Map((plan?.candidates ?? []).map((candidate) => [candidate.lineId, candidate])), [plan]);
  const low = plan ? plan.candidates.filter((candidate) => candidate.confidence < LOW_SYNC_CONFIDENCE).length : 0;
  const delta = selected && selected.durationSec !== null && audioSec !== null ? selected.durationSec - audioSec : null;

  const apply = (): void => {
    if (!selected || !plan) return;
    const name = `LRCLIB · ${selected.trackName}${selected.artistName ? ` — ${selected.artistName}` : ""}`;
    if (onApply({ fileName: name, plan })) onClose();
  };

  return (
    <Modal
      open={open}
      wide
      title={t("سینک لیریک از LRCLIB", "Synced lyrics from LRCLIB")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("بستن", "Close")}
          </Button>
          <Button onClick={apply} disabled={!plan || plan.candidates.length === 0}>
            {plan && plan.candidates.length
              ? t(`اعمال سینک (${plan.candidates.length} سطر)`, `Apply sync (${plan.candidates.length} lines)`)
              : t("اعمال سینک", "Apply sync")}
          </Button>
        </>
      }
    >
      <p className="tiny muted lrclib-intro">
        {t(
          "جستجو در پایگاه آزاد LRCLIB (آنلاین؛ فقط نام آهنگ، خواننده و مدت صوت فرستاده می‌شود). فقط زمان سطرها برداشته می‌شود؛ متن و ترجمه همان جیسون خودتان می‌ماند. زمان‌ها با برچسب «وارداتی» و تأییدنشده می‌آیند و با Ctrl+Z برمی‌گردند.",
          "Searches the free LRCLIB database (online; only the title, artist and audio duration are sent). Only the line times are used — the text and translations stay those of your JSON. Timings arrive labelled \"imported\", unconfirmed, and Ctrl+Z undoes them.",
        )}
      </p>
      <form
        className="row gap-sm wrap lrclib-search"
        onSubmit={(event) => {
          event.preventDefault();
          void search(trackName, artistName);
        }}
      >
        <TextInput value={trackName} onChange={setTrackName} placeholder={t("نام آهنگ", "Track")} dir="auto" />
        <TextInput value={artistName} onChange={setArtistName} placeholder={t("خواننده", "Artist")} dir="auto" />
        <Button type="submit" icon={Search} disabled={busy || !trackName.trim()}>
          {busy ? t("در حال جستجو…", "Searching…") : t("جستجو", "Search")}
        </Button>
      </form>

      {error && (
        <Callout tone="bad" title={t("جستجو انجام نشد", "The search failed")}>
          {error}
        </Callout>
      )}
      {results && results.length === 0 && (
        <Callout tone="warn" title={t("چیزی پیدا نشد", "Nothing found")}>
          {t("نام آهنگ یا خواننده را کوتاه‌تر یا به شکل رسمی بنویسید و دوباره جستجو کنید.", "Try a shorter or the official title / artist name and search again.")}
        </Callout>
      )}

      {results && results.length > 0 && (
        <div className="lrclib-results" role="listbox" aria-label={t("نتیجه‌ها", "Results")}>
          {results.map((record) => {
            const diff = record.durationSec !== null && audioSec !== null ? record.durationSec - audioSec : null;
            const near = diff !== null && Math.abs(diff) <= SAME_RECORDING_SEC;
            return (
              <button
                type="button"
                key={record.id}
                role="option"
                aria-selected={record.id === selectedId}
                className={`lrclib-result${record.id === selectedId ? " is-selected" : ""}`}
                disabled={!record.syncedLyrics}
                onClick={() => setSelectedId(record.id)}
              >
                <span className="lrclib-result-title">
                  {record.trackName} <span className="muted">— {record.artistName}</span>
                </span>
                <span className="lrclib-result-meta tiny">
                  {record.albumName && <span className="muted">{record.albumName}</span>}
                  <span>{minutes(record.durationSec)}</span>
                  {diff !== null && (
                    <Badge tone={near ? "ok" : "warn"}>
                      {near ? t("هم‌اندازهٔ صوت شما", "same length as your audio") : `Δ ${diff > 0 ? "+" : ""}${Math.round(diff)}s`}
                    </Badge>
                  )}
                  {record.syncedLyrics ? (
                    <Badge tone="info">{t("سینک‌شده", "synced")}</Badge>
                  ) : (
                    <Badge tone="neutral">{record.instrumental ? t("بی‌کلام", "instrumental") : t("بدون زمان", "no timings")}</Badge>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {plan && selected && (
        <div className="lrclib-preview">
          {plan.rejected ? (
            <Callout tone="bad" title={t("این رکورد قابل استفاده نیست", "This record cannot be used")}>
              {plan.rejected}
            </Callout>
          ) : (
            <Callout
              tone={plan.candidates.length === 0 ? "bad" : plan.candidates.length < lines.length || low ? "warn" : "ok"}
              title={t(`${plan.candidates.length} از ${lines.length} سطر جفت شد`, `${plan.candidates.length} of ${lines.length} lines paired`)}
            >
              {[
                low ? t(`${low} سطر کم‌اطمینان (زرد)`, `${low} low-confidence (yellow)`) : "",
                lines.length - plan.candidates.length > 0 ? t(`${lines.length - plan.candidates.length} سطر بدون زمان می‌ماند`, `${lines.length - plan.candidates.length} stay untimed`) : "",
                delta !== null && Math.abs(delta) > SAME_RECORDING_SEC
                  ? t(
                      `مدت این نسخه ${Math.abs(Math.round(delta))} ثانیه با صوت شما فرق دارد؛ شاید نسخهٔ دیگری است. بعد از اعمال گوش کنید و اگر لازم بود «جابه‌جایی همه» را بزنید.`,
                      `This version is ${Math.abs(Math.round(delta))} s ${delta > 0 ? "longer" : "shorter"} than your audio — maybe another recording. Listen after applying and use "Shift all" if needed.`,
                    )
                  : "",
              ]
                .filter(Boolean)
                .join(" · ") || t("همهٔ سطرها جفت شدند.", "Every line found its partner.")}
            </Callout>
          )}
          <ol className="lrclib-pairs">
            {lines.map((line, index) => {
              const candidate = byLine.get(line.id);
              return (
                <li key={line.id} className={candidate ? (candidate.confidence < LOW_SYNC_CONFIDENCE ? "is-low" : "") : "is-missing"}>
                  <span className="lrclib-pair-n">{index + 1}</span>
                  <span className="lrclib-pair-time">{candidate ? formatMs(candidate.startMs) : "—"}</span>
                  <span className="lrclib-pair-text">{line.text}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </Modal>
  );
}
