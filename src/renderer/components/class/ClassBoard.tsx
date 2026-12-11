import React from "react";
import type { BoardState, ClassElement, ClassRewriteChunk, ClassTeachStep } from "@shared/songClass";
import type { LyricLine } from "@shared/types";

/**
 * The class whiteboard (guide §6.2/§6.3): elements top to bottom in show
 * order, flat (no shadows, no colour ramps), marker highlights, focus dims
 * the rest to 35 %, rewrite morphs. Used by the simulator and the editor's
 * board preview.
 */

function Highlighted({ text, marks, dir }: { text: string; marks: readonly string[] | undefined; dir?: "ltr" | "rtl" }): React.ReactElement {
  if (!marks?.length || !text) return <span dir={dir}>{text}</span>;
  const parts: { text: string; mark: boolean }[] = [];
  let rest = text;
  while (rest) {
    let best: { index: number; length: number } | null = null;
    for (const mark of marks) {
      if (!mark) continue;
      const index = rest.toLocaleLowerCase().indexOf(mark.toLocaleLowerCase());
      if (index >= 0 && (!best || index < best.index)) best = { index, length: mark.length };
    }
    if (!best) {
      parts.push({ text: rest, mark: false });
      break;
    }
    if (best.index > 0) parts.push({ text: rest.slice(0, best.index), mark: false });
    parts.push({ text: rest.slice(best.index, best.index + best.length), mark: true });
    rest = rest.slice(best.index + best.length);
  }
  return (
    <span dir={dir}>
      {parts.map((part, index) =>
        part.mark ? (
          <mark key={index} className="cb-mark">
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{part.text}</React.Fragment>
        ),
      )}
    </span>
  );
}

function writeStyle(text: string): React.CSSProperties {
  return { ["--cb-write" as string]: `${Math.min(900, 35 * [...text].length)}ms` };
}

function Chunks({ chunks, after }: { chunks: readonly ClassRewriteChunk[]; after: boolean }): React.ReactElement {
  return (
    <span className="cb-chunks" dir="ltr">
      {chunks.map((chunk) => (
        <span key={chunk.id} className={`cb-chunk${chunk.mark ? ` is-${chunk.mark}` : ""}${after ? " is-after" : ""}`}>
          {chunk.text}
        </span>
      ))}
    </span>
  );
}

export function BoardElement({
  element,
  lyrics,
  marks,
  morphed,
  onTapSegment,
  onTapLyric,
}: {
  element: ClassElement;
  lyrics: readonly Pick<LyricLine, "id" | "text" | "translationFa">[];
  marks?: readonly string[];
  morphed?: boolean;
  onTapSegment?: (segmentId: string) => void;
  onTapLyric?: (lineId: string) => void;
}): React.ReactElement {
  switch (element.type) {
    case "lyric": {
      const line = lyrics.find((candidate) => candidate.id === element.lineId);
      const text = line?.text ?? element.lineId;
      return (
        <button type="button" className="cb-el cb-lyric cb-write" style={writeStyle(text)} onClick={() => onTapLyric?.(element.lineId)} disabled={!onTapLyric}>
          <span className="cb-target">
            <Highlighted text={text} marks={marks} dir="ltr" />
          </span>
          {line?.translationFa ? (
            <span className="cb-fa" dir="rtl">
              {line.translationFa}
            </span>
          ) : null}
        </button>
      );
    }
    case "text":
      return (
        <div className={`cb-el cb-text cb-style-${element.style} cb-write`} style={writeStyle(element.text)} dir={element.lang === "fa" ? "rtl" : "ltr"}>
          <Highlighted text={element.text} marks={marks} dir={element.lang === "fa" ? "rtl" : "ltr"} />
        </div>
      );
    case "word":
      return (
        <button
          type="button"
          className="cb-el cb-card cb-word cb-pop"
          onClick={() => element.segment && onTapSegment?.(element.segment)}
          disabled={!element.segment || !onTapSegment}
        >
          <span className="cb-word-top" dir="ltr">
            <strong className="cb-target">
              <Highlighted text={element.text} marks={marks} dir="ltr" />
            </strong>
            {element.ipa ? <span className="cb-ipa">/{element.ipa}/</span> : null}
          </span>
          {element.partFa ? <span className="cb-part">{element.partFa}</span> : null}
          <span className="cb-fa" dir="rtl">
            {element.meaningFa}
          </span>
          {element.noteFa ? (
            <span className="cb-note" dir="rtl">
              {element.noteFa}
            </span>
          ) : null}
        </button>
      );
    case "example":
      return (
        <button
          type="button"
          className="cb-el cb-example cb-write"
          style={writeStyle(element.text)}
          onClick={() => element.segment && onTapSegment?.(element.segment)}
          disabled={!element.segment || !onTapSegment}
        >
          <span className="cb-target">
            <Highlighted text={element.text} marks={marks} dir="ltr" />
          </span>
          <span className="cb-fa" dir="rtl">
            {element.meaningFa}
          </span>
        </button>
      );
    case "rewrite":
      return (
        <div className="cb-el cb-card cb-rewrite cb-pop">
          <Chunks chunks={morphed ? element.to : element.from.map((chunk) => ({ ...chunk, mark: undefined }))} after={!!morphed} />
          {morphed ? (
            <span className="cb-rewrite-from" dir="ltr">
              {element.from.map((chunk) => chunk.text).join(" ")}
            </span>
          ) : null}
          {element.noteFa ? (
            <span className="cb-note" dir="rtl">
              {element.noteFa}
            </span>
          ) : null}
        </div>
      );
    case "table":
      return (
        <div className="cb-el cb-card cb-table cb-pop">
          {element.titleFa ? <strong dir="rtl">{element.titleFa}</strong> : null}
          <table dir="auto">
            <thead>
              <tr>
                {element.columns.map((column, index) => (
                  <th key={index} dir="auto">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {element.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} dir="auto">
                      <Highlighted text={cell} marks={marks} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "compare":
      return (
        <div className="cb-el cb-card cb-compare cb-pop">
          {element.items.map((item, index) => (
            <div key={index} className={`cb-compare-item ${item.correct ? "is-ok" : "is-bad"}`}>
              <span className="cb-compare-sign" aria-hidden="true">
                {item.correct ? "✓" : "✗"}
              </span>
              <span className="cb-target" dir="ltr">
                <Highlighted text={item.text} marks={marks} dir="ltr" />
              </span>
              {item.noteFa ? (
                <span className="cb-note" dir="rtl">
                  {item.noteFa}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      );
    case "dialogue":
      return (
        <div className="cb-el cb-card cb-dialogue cb-pop">
          {element.lines.map((line, index) => (
            <button
              type="button"
              key={index}
              className={`cb-dialogue-line speaker-${line.speaker}`}
              onClick={() => line.segment && onTapSegment?.(line.segment)}
              disabled={!line.segment || !onTapSegment}
            >
              <span className="cb-speaker">{line.speaker.toUpperCase()}</span>
              <span className="cb-target" dir="ltr">
                <Highlighted text={line.text} marks={marks} dir="ltr" />
              </span>
              <span className="cb-fa" dir="rtl">
                {line.meaningFa}
              </span>
            </button>
          ))}
        </div>
      );
    case "sound":
      return (
        <div className="cb-el cb-card cb-sound cb-pop">
          <span className="cb-sound-row" dir="ltr">
            <span className="cb-target">{element.written}</span>
            <span aria-hidden="true">→</span>
            <span className="cb-spoken">{element.spoken}</span>
          </span>
          {element.ipa ? (
            <span className="cb-ipa" dir="ltr">
              /{element.ipa}/
            </span>
          ) : null}
          {element.noteFa ? (
            <span className="cb-note" dir="rtl">
              {element.noteFa}
            </span>
          ) : null}
        </div>
      );
  }
}

export function ClassBoard({
  step,
  state,
  lyrics,
  onTapSegment,
  onTapLyric,
  dimmed,
}: {
  step: ClassTeachStep | null;
  state: BoardState;
  lyrics: readonly Pick<LyricLine, "id" | "text" | "translationFa">[];
  onTapSegment?: (segmentId: string) => void;
  onTapLyric?: (lineId: string) => void;
  dimmed?: boolean;
}): React.ReactElement {
  const byId = new Map((step?.board ?? []).map((element) => [element.id, element]));
  const visible = state.visible.map((id) => byId.get(id)).filter((element): element is ClassElement => !!element);
  return (
    <div className={`cb-board${dimmed ? " is-dimmed" : ""}`}>
      {state.kept.map((element) => (
        <div key={`kept-${element.id}`} className="cb-slot is-kept">
          <BoardElement element={element} lyrics={lyrics} />
        </div>
      ))}
      {visible.map((element) => (
        <div
          key={`${step?.id}-${element.id}`}
          className={`cb-slot${state.focus && state.focus !== element.id ? " is-unfocused" : ""}${state.focus === element.id ? " is-focus" : ""}`}
        >
          <BoardElement
            element={element}
            lyrics={lyrics}
            marks={state.highlights[element.id]}
            morphed={state.morphed.includes(element.id)}
            onTapSegment={onTapSegment}
            onTapLyric={onTapLyric}
          />
        </div>
      ))}
    </div>
  );
}
