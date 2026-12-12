import React, { useMemo, useState } from "react";
import { Check, Volume2, X } from "lucide-react";
import { shuffleNotIdentity } from "@shared/songClass";
import type { AnswerableCheck, ClassAnswer, ClassAnswerResult } from "@shared/classAnswer";
import { useLang } from "../../i18n";

/**
 * Question card (class guide §6.1-4, voices guide §6). Locked once answered;
 * shows the result. Used by the class simulator and the voices simulator.
 */
export function ClassCheckCard({
  check,
  result,
  review,
  onAnswer,
  onListen,
  footer,
}: {
  check: AnswerableCheck;
  result: (ClassAnswerResult & { dontKnow: boolean }) | null;
  review: boolean;
  onAnswer: (answer: ClassAnswer | null) => void;
  /** listen checks: play the sound again. */
  onListen: () => void;
  /** Extra controls under the result (e.g. «دوباره گوش بده»). */
  footer?: React.ReactNode;
}): React.ReactElement {
  const { t } = useLang();
  const locked = !!result;
  const [typed, setTyped] = useState("");
  const [left, setLeft] = useState<string | null>(null);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<string[]>([]);
  const shuffledRight = useMemo(() => (check.type === "match" ? shuffleNotIdentity(check.pairs.map((pair) => pair.id)) : []), [check]);
  const shuffledChunks = useMemo(() => (check.type === "order" ? shuffleNotIdentity(check.chunks.map((chunk) => chunk.id)) : []), [check]);

  const body = (): React.ReactNode => {
    switch (check.type) {
      case "choice":
      case "listen":
        return (
          <>
            {check.type === "listen" ? (
              <button type="button" className="cc-listen" onClick={() => onListen()}>
                <Volume2 size={16} aria-hidden="true" /> {t("دوباره بشنو", "Listen again")}
              </button>
            ) : null}
            <div className="cc-options">
              {check.options.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  className={`cc-option${locked && option.id === check.correctId ? " is-ok" : ""}`}
                  disabled={locked}
                  dir="auto"
                  onClick={() => onAnswer({ type: check.type, optionId: option.id })}
                >
                  {option.text}
                </button>
              ))}
            </div>
          </>
        );
      case "truefalse":
        return (
          <>
            <p className="cc-statement" dir="auto">
              {check.statement}
            </p>
            <div className="cc-options is-two">
              <button
                type="button"
                className={`cc-option${locked && check.answer ? " is-ok" : ""}`}
                disabled={locked}
                onClick={() => onAnswer({ type: "truefalse", value: true })}
              >
                {t("درسته", "True")}
              </button>
              <button
                type="button"
                className={`cc-option${locked && !check.answer ? " is-ok" : ""}`}
                disabled={locked}
                onClick={() => onAnswer({ type: "truefalse", value: false })}
              >
                {t("غلطه", "False")}
              </button>
            </div>
          </>
        );
      case "blank":
        return (
          <>
            <p className="cc-statement" dir="ltr">
              {check.text}
            </p>
            {check.options?.length ? (
              <div className="cc-options">
                {check.options.map((option) => (
                  <button
                    type="button"
                    key={option}
                    className="cc-option"
                    disabled={locked}
                    dir="ltr"
                    onClick={() => onAnswer({ type: "blank", text: option })}
                  >
                    {option}
                  </button>
                ))}
              </div>
            ) : (
              <form
                className="cc-typed"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (typed.trim()) onAnswer({ type: "blank", text: typed });
                }}
              >
                <input
                  className="input"
                  dir="ltr"
                  value={typed}
                  disabled={locked}
                  onChange={(event) => setTyped(event.target.value)}
                  placeholder={t("جواب را بنویس", "Type the answer")}
                />
                <button type="submit" className="cc-submit" disabled={locked || !typed.trim()}>
                  {t("ثبت", "Submit")}
                </button>
              </form>
            )}
          </>
        );
      case "match": {
        const byId = new Map(check.pairs.map((pair) => [pair.id, pair]));
        const usedRight = new Set(Object.values(pairs));
        return (
          <>
            <div className="cc-match">
              <div className="cc-col">
                {check.pairs.map((pair) => (
                  <button
                    type="button"
                    key={pair.id}
                    className={`cc-chip${left === pair.id ? " is-picked" : ""}${pairs[pair.id] ? " is-joined" : ""}`}
                    disabled={locked}
                    dir="auto"
                    onClick={() => {
                      if (pairs[pair.id]) {
                        const next = { ...pairs };
                        delete next[pair.id];
                        setPairs(next);
                      }
                      setLeft(pair.id);
                    }}
                  >
                    {pair.left}
                    {pairs[pair.id] ? <small dir="auto"> ← {byId.get(pairs[pair.id])?.right}</small> : null}
                  </button>
                ))}
              </div>
              <div className="cc-col">
                {shuffledRight.map((id) => (
                  <button
                    type="button"
                    key={id}
                    className={`cc-chip${usedRight.has(id) ? " is-joined" : ""}`}
                    disabled={locked || !left || usedRight.has(id)}
                    dir="auto"
                    onClick={() => {
                      if (!left) return;
                      setPairs({ ...pairs, [left]: id });
                      setLeft(null);
                    }}
                  >
                    {byId.get(id)?.right}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="cc-submit"
              disabled={locked || Object.keys(pairs).length !== check.pairs.length}
              onClick={() => onAnswer({ type: "match", pairs })}
            >
              {t("ثبت جواب", "Submit")}
            </button>
          </>
        );
      }
      case "order": {
        const byId = new Map(check.chunks.map((chunk) => [chunk.id, chunk.text]));
        return (
          <>
            <div className="cc-answer-line" dir="ltr">
              {order.length === 0 ? <span className="cc-placeholder">{t("تکه‌ها را به‌ترتیب بزن", "Tap the pieces in order")}</span> : null}
              {order.map((id) => (
                <button type="button" key={id} className="cc-chip is-joined" disabled={locked} onClick={() => setOrder(order.filter((item) => item !== id))}>
                  {byId.get(id)}
                </button>
              ))}
            </div>
            <div className="cc-pool" dir="ltr">
              {shuffledChunks
                .filter((id) => !order.includes(id))
                .map((id) => (
                  <button type="button" key={id} className="cc-chip" disabled={locked} onClick={() => setOrder([...order, id])}>
                    {byId.get(id)}
                  </button>
                ))}
            </div>
            <button
              type="button"
              className="cc-submit"
              disabled={locked || order.length !== check.chunks.length}
              onClick={() => onAnswer({ type: "order", order })}
            >
              {t("ثبت جواب", "Submit")}
            </button>
          </>
        );
      }
    }
  };

  return (
    <div className={`cc-card${result ? (result.correct ? " is-correct" : " is-wrong") : ""}`} role="group" aria-label={check.questionFa}>
      <div className="cc-head" dir="rtl">
        <strong>{check.questionFa}</strong>
        {review ? <span className="cc-review">{t("قبلاً جواب دادی", "Already answered")}</span> : null}
      </div>
      {body()}
      {!locked ? (
        <button type="button" className="cc-dontknow" onClick={() => onAnswer(null)}>
          {t("نمی‌دونم", "I don't know")}
        </button>
      ) : null}
      {result ? (
        <div className={`cc-result ${result.correct ? "is-ok" : "is-bad"}`} dir="rtl">
          <span className="cc-result-sign" aria-hidden="true">
            {result.correct ? <Check size={18} /> : <X size={18} />}
          </span>
          <div>
            <strong>
              {result.correct ? t("آفرین، درسته", "Correct") : result.dontKnow ? t("اشکالی نداره", "That's fine") : t("بیشتر دقت کن", "Look more closely")}
            </strong>
            {!result.correct && !review ? (
              <p>
                {t("جواب درست:", "Correct answer:")} <span dir="auto">{result.correctText}</span>
              </p>
            ) : null}
            {!review ? <p className="cc-explain">{check.explainFa}</p> : null}
          </div>
        </div>
      ) : null}
      {result && footer ? <div className="cc-footer">{footer}</div> : null}
    </div>
  );
}
