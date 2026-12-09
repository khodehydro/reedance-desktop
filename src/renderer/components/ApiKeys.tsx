import React, { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { ApiKeyKind, KeyListStatus, KeyTestResult, TtsKeySlot } from "@shared/tts";
import { api } from "../api";
import { useLang } from "../i18n";
import { Badge, Button, useToast } from "./ui";

/*
 * Google AI Studio key lists (Studio 1.0.22): any number of keys, one list
 * for speech (TTS) and one for cover images. Several keys can be pasted at
 * once (one per line). Keys never come back from the main process.
 */

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : String(error);

export function useKeyStatus(kind: ApiKeyKind): [KeyListStatus | null, (status: KeyListStatus) => void] {
  const [status, setStatus] = useState<KeyListStatus | null>(null);
  useEffect(() => {
    let active = true;
    void api.keys
      .status(kind)
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [kind]);
  return [status, setStatus];
}

function clock(iso: string, lang: "fa" | "en"): string {
  return new Date(iso).toLocaleString(lang === "fa" ? "fa-IR" : "en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
}

type Busy = "clear" | "test" | "reset" | null;

function KeyRow({
  kind,
  slot,
  number,
  active,
  onStatus,
  test,
  onTest,
}: {
  kind: ApiKeyKind;
  slot: TtsKeySlot;
  number: number;
  active: boolean;
  onStatus: (status: KeyListStatus) => void;
  test: KeyTestResult | null;
  onTest: (result: KeyTestResult | null) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState<Busy>(null);

  const run = async (which: Busy, action: () => Promise<void>): Promise<void> => {
    setBusy(which);
    try {
      await action();
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={`tts-slot is-filled${active ? " is-active" : ""}`} data-kind={kind}>
      <div className="tts-slot-head">
        <strong className="tts-slot-num">{t(`کلید ${number}`, `Key ${number}`)}</strong>
        <Badge tone="ok">
          <bdi dir="ltr">••••{slot.last4}</bdi>
        </Badge>
        {active ? <Badge tone="info">{t("در حال استفاده", "in use")}</Badge> : null}
        {slot.exhaustedUntil ? (
          <Badge tone="warn" title={t("سهمیهٔ روزانه نیمه‌شب آمریکا (حدود ۱۱:۳۰ صبح ایران / ۹ صبح هلند) پر می‌شود.", "Daily quotas reset at midnight Pacific time.")}>
            {t(`سهمیهٔ امروز تمام · تا ${clock(slot.exhaustedUntil, lang)}`, `quota used up · until ${clock(slot.exhaustedUntil, lang)}`)}
          </Badge>
        ) : null}
        {slot.invalid ? (
          <Badge tone="bad" title={slot.invalid}>
            {t("نامعتبر", "rejected")}
          </Badge>
        ) : null}
        {!slot.encrypted ? <Badge tone="muted">{t("بدون رمزگذاری سیستم", "not OS-encrypted")}</Badge> : null}
        <span className="tts-slot-actions">
          <Button
            size="sm"
            onClick={() =>
              void run("test", async () => {
                onTest(null);
                onTest(await api.keys.test(kind, slot.slot));
                onStatus(await api.keys.status(kind));
              })
            }
            disabled={busy !== null}
          >
            {busy === "test" ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("تست", "Test")}
          </Button>
          {slot.exhaustedUntil || slot.invalid ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void run("reset", async () => onStatus(await api.keys.reset(kind, slot.slot)))}
              disabled={busy !== null}
              title={t("مثلاً بعد از فعال کردن پرداخت", "e.g. after enabling billing")}
            >
              {t("بازنشانی وضعیت", "Reset state")}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void run("clear", async () => {
                onTest(null);
                onStatus(await api.keys.remove(kind, slot.slot));
              })
            }
            disabled={busy !== null}
          >
            {t("حذف", "Remove")}
          </Button>
        </span>
      </div>
      {test ? (
        <p className={`tiny tts-slot-test ${test.ok ? "is-ok" : "is-bad"}`}>
          {test.ok ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}{" "}
          {test.message}
          {test.status > 0 ? (
            <bdi dir="ltr" className="muted">
              {" "}
              · HTTP {test.status} · {test.latencyMs} ms
            </bdi>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** Masked multi-line input: paste one key or many (one per line). */
export function AddKeysForm({
  kind,
  onStatus,
  compact,
}: {
  kind: ApiKeyKind;
  onStatus: (status: KeyListStatus) => void;
  compact?: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async (): Promise<void> => {
    if (!value.trim()) return;
    setBusy(true);
    try {
      const result = await api.keys.add(kind, value);
      onStatus(result.status);
      setValue("");
      const extra = [
        result.duplicates > 0 ? t(`${result.duplicates} تکراری`, `${result.duplicates} duplicate`) : "",
        result.invalid > 0 ? t(`${result.invalid} نامعتبر`, `${result.invalid} not a key`) : "",
      ]
        .filter(Boolean)
        .join("، ");
      toast.push(
        result.added === 1 && !extra
          ? t("کلید اضافه شد.", "Key added.")
          : t(`${result.added} کلید اضافه شد${extra ? ` (${extra} کنار گذاشته شد)` : ""}.`, `${result.added} key(s) added${extra ? ` (${extra} skipped)` : ""}.`),
        result.added > 0 && !extra ? "ok" : "warn",
      );
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`tts-add${compact ? " is-compact" : ""}`}>
      <textarea
        className={`input mono tts-add-input${value ? " is-masked" : ""}`}
        dir="ltr"
        rows={compact ? 1 : 2}
        value={value}
        spellCheck={false}
        autoComplete="off"
        placeholder="AIza…"
        aria-label={kind === "image" ? t("افزودن کلید تصویر", "Add image key") : t("افزودن کلید صدا", "Add speech key")}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void add();
          }
        }}
      />
      <Button variant="primary" size="sm" onClick={() => void add()} disabled={!value.trim() || busy}>
        {busy ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {compact ? t("ذخیره کلید", "Save key") : t("افزودن", "Add")}
      </Button>
    </div>
  );
}

/** Settings: every stored key of one kind, "add", "test all" and the rotation explanation. */
export function KeyList({ kind, status, onStatus }: { kind: ApiKeyKind; status: KeyListStatus | null; onStatus: (status: KeyListStatus) => void }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [tests, setTests] = useState<Record<number, KeyTestResult | null>>({});
  const [testingAll, setTestingAll] = useState(false);
  const keys = status?.keys ?? [];

  const testAll = async (): Promise<void> => {
    setTestingAll(true);
    setTests({});
    try {
      const results = await api.keys.testAll(kind);
      setTests(Object.fromEntries(results.map((result) => [result.slot ?? 0, result])));
      onStatus(await api.keys.status(kind));
      const ok = results.filter((result) => result.ok).length;
      toast.push(t(`${ok} از ${results.length} کلید سالم است.`, `${ok} of ${results.length} keys work.`), ok === results.length ? "ok" : "warn");
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setTestingAll(false);
    }
  };

  return (
    <div className="tts-key" data-kind={kind}>
      <div className="row between gap-sm wrap">
        <span className="row gap-sm">
          {keys.length > 0 ? (
            <Badge tone="ok">{t(`${keys.length} کلید ذخیره شده`, `${keys.length} key(s) saved`)}</Badge>
          ) : (
            <Badge tone="warn">{t("کلیدی ذخیره نشده", "No key saved")}</Badge>
          )}
        </span>
        <Button size="sm" onClick={() => void testAll()} disabled={keys.length === 0 || testingAll}>
          {testingAll ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("تست همهٔ کلیدها", "Test all keys")}
        </Button>
      </div>
      <p className="tiny muted">
        {kind === "image"
          ? t(
              "هر تعداد کلید که بخواهید. ⚠️ مدل‌های تصویر Gemini سطح رایگان ندارند: پروژهٔ گوگلِ هر کلید باید پرداخت (billing) فعال داشته باشد. اگر کلیدی به محدودیت یا سقف بخورد، کلید بعدی خودکار جایش را می‌گیرد.",
              "As many keys as you like. ⚠️ Gemini image models have no free tier: each key's Google project needs billing enabled. When a key hits a limit, the next one takes over automatically.",
            )
          : t(
              "هر تعداد کلید که بخواهید؛ وارد کردن کلید اختیاری است. وقتی سهمیهٔ کلید در حال استفاده تمام شود یا به محدودیت تعداد درخواست بخورد، استودیو خودکار سراغ کلید بعدی می‌رود و کلید تمام‌شده را تا نیمه‌شب آمریکا کنار می‌گذارد. ⚠️ سهمیهٔ گوگل برای هر «پروژه» است، نه هر کلید: کلیدهای یک پروژه سهمیهٔ مشترک دارند، پس هر کلید را از یک پروژه (یا حساب گوگل) جدا بسازید.",
              "As many keys as you like; all optional. When the key in use runs out of quota or hits a rate limit, the studio moves to the next key automatically and sets the used-up one aside until midnight Pacific. ⚠️ Google quotas are per project, not per key: keys of one project share it, so create each key in a separate Google Cloud project (or account).",
            )}
      </p>
      {keys.length > 0 ? (
        <div className="tts-slots">
          {keys.map((slot, index) => (
            <KeyRow
              key={slot.slot}
              kind={kind}
              slot={slot}
              number={index + 1}
              active={keys.length > 1 && status?.activeSlot === slot.slot}
              onStatus={onStatus}
              test={tests[slot.slot] ?? null}
              onTest={(result) => setTests((current) => ({ ...current, [slot.slot]: result }))}
            />
          ))}
        </div>
      ) : null}
      <AddKeysForm kind={kind} onStatus={onStatus} />
      <p className="tiny muted">
        {t("می‌توانید چند کلید را یک‌جا بچسبانید (هر کدام در یک خط). ", "You can paste several keys at once (one per line). ")}
        {t(
          "کلیدها را از aistudio.google.com/api-keys بسازید. فقط روی همین کامپیوتر و رمزگذاری‌شده نگه داشته می‌شوند و فقط به سرور گوگل فرستاده می‌شوند. «تست» سهمیه‌ای مصرف نمی‌کند.",
          "Create keys at aistudio.google.com/api-keys. They stay on this computer, encrypted, and are only ever sent to Google. “Test” uses no quota.",
        )}
        {kind === "tts" ? t(" در سطح رایگان، گوگل ممکن است از متن‌ها برای بهبود مدل استفاده کند.", " On the free tier Google may use the text to improve its models.") : null}
      </p>
    </div>
  );
}
