import React, { useEffect, useState } from "react";
import type { AppInfo, Settings, ThemeMode } from "@shared/types";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatDate } from "../format";
import { Button, Callout, Field, KeyValue, Mono, Section, TextInput, useToast } from "./ui";
import { TtsSettingsSection } from "./Tts";
import { ImageSettingsSection } from "./CoverImage";

/**
 * Settings stays small on purpose: language, appearance, where exports go and
 * an optional hosting base URL. The export encryption and signing keys are
 * embedded in the app itself; the operator never sees or manages them.
 */
export function SettingsPage({
  info,
  settings,
  onSettings,
  onRefreshLibrary,
  onBootInfo,
}: {
  info: AppInfo | null;
  settings: Settings | null;
  onSettings: (settings: Settings) => void;
  onRefreshLibrary: () => Promise<void>;
  onBootInfo: () => void;
}): React.ReactElement {
  const { t, lang, setLang } = useLang();
  const toast = useToast();
  const [archiveDir, setArchiveDir] = useState(settings?.archiveDir ?? "");
  const [manifestBase, setManifestBase] = useState(settings?.defaultManifestBaseUrl ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings) {
      setArchiveDir(settings.archiveDir);
      setManifestBase(settings.defaultManifestBaseUrl);
    }
  }, [settings]);

  const save = async (patch: Partial<Settings> = {}): Promise<void> => {
    setBusy(true);
    try {
      const next = await api.settings.set({
        archiveDir,
        defaultManifestBaseUrl: manifestBase,
        ...patch,
      });
      onSettings(next);
      await onRefreshLibrary();
      toast.push(t("ذخیره شد.", "Saved."), "ok");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(false);
    }
  };

  const pickArchive = async (): Promise<void> => {
    const folder = await api.settings.pickFolder(t("پوشهٔ خروجی‌ها", "Output folder"));
    if (folder) setArchiveDir(folder);
  };

  const setPublishHighlights = async (publishHighlights: boolean): Promise<void> => {
    try {
      const next = await api.settings.set({ publishHighlights });
      onSettings(next);
      toast.push(
        publishHighlights
          ? t("«مهم‌ها» از این به بعد در بسته‌های آهنگ منتشر می‌شود.", "Highlights are now published in song packs.")
          : t("«مهم‌ها» در بسته‌ها منتشر نمی‌شود.", "Highlights are no longer published in packs."),
        "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  };

  const setEmbedRelease = async (embedReleaseInLesson: boolean): Promise<void> => {
    try {
      const next = await api.settings.set({ embedReleaseInLesson });
      onSettings(next);
      toast.push(
        embedReleaseInLesson
          ? t("نسخه از این به بعد داخل lesson.json بستهٔ آهنگ نوشته می‌شود.", "The version is now written inside the song pack's lesson.json.")
          : t("نسخه فقط در نام فایل بسته می‌ماند.", "The version stays in the pack file name only."),
        "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  };

  const setStoryWordLinks = async (publishStoryWordLinks: boolean): Promise<void> => {
    try {
      const next = await api.settings.set({ publishStoryWordLinks });
      onSettings(next);
      toast.push(
        publishStoryWordLinks
          ? t("واژه‌های آهنگ در داستان از این به بعد در بسته علامت می‌خورند تا اندروید پررنگشان کند.", "Song words in the story are now marked in packs so Android draws them bold.")
          : t("واژه‌های آهنگ در داستان دیگر در بسته علامت نمی‌خورند.", "Song words in the story are no longer marked in packs."),
        "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  };

  const setTheme = async (theme: ThemeMode): Promise<void> => {
    if (!settings) return;
    const next = await api.settings.set({ theme });
    onSettings(next);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t("تنظیمات", "Settings")}</h1>
          <p className="muted">
            {t(
              "چند تنظیم ساده: ظاهر، زبان، ساخت صدا با Gemini و محل ذخیرهٔ فایل‌های خروجی.",
              "A few simple settings: appearance, language, Gemini voice generation and where output files are stored.",
            )}
          </p>
        </div>
      </div>

      <Section title={t("ظاهر", "Appearance")}>
        <div className="theme-cards">
          {(
            [
              { id: "dark" as ThemeMode, fa: "تیره", en: "Dark", icon: "☾" },
              { id: "light" as ThemeMode, fa: "روشن", en: "Light", icon: "☀" },
              { id: "system" as ThemeMode, fa: "مطابق سیستم", en: "System", icon: "◐" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              className={`theme-card${(settings?.theme ?? "dark") === option.id ? " theme-card-active" : ""}`}
              onClick={() => void setTheme(option.id)}
            >
              <span className="theme-card-icon">{option.icon}</span>
              <span>{t(option.fa, option.en)}</span>
            </button>
          ))}
        </div>
        <Field label={t("زبان رابط", "interface language")}>
          <div className="row gap-sm">
            <Button size="sm" variant={lang === "fa" ? "primary" : "ghost"} onClick={() => setLang("fa")}>
              فارسی
            </Button>
            <Button size="sm" variant={lang === "en" ? "primary" : "ghost"} onClick={() => setLang("en")}>
              English
            </Button>
          </div>
        </Field>
      </Section>

      <TtsSettingsSection />
      <ImageSettingsSection />

      <Section
        title={t("خروجی", "Output")}
        description={t(
          "فایل‌های ساخته‌شده در این پوشه نگه داشته می‌شوند تا نسخه‌های قبلی از دست نروند.",
          "Built packs are kept in this folder so older versions are never lost.",
        )}
      >
        <div className="form-grid">
          <Field label={t("پوشهٔ خروجی‌ها", "output folder")} wide>
            <div className="row gap-sm">
              <TextInput value={archiveDir} onChange={setArchiveDir} mono dir="ltr" />
              <Button size="sm" variant="ghost" onClick={() => void pickArchive()}>
                {t("انتخاب…", "Choose…")}
              </Button>
            </div>
          </Field>
          <Field
            label={t("نشانی پایهٔ میزبانی (اختیاری)", "hosting base URL (optional)")}
            hint={t("اگر جایی منتشر نمی‌کنید خالی بگذارید.", "Leave empty when nothing is hosted.")}
            wide
          >
            <TextInput value={manifestBase} onChange={setManifestBase} mono dir="ltr" />
          </Field>
        </div>
        <label className="row gap-sm settings-check">
          <input
            type="checkbox"
            checked={!!settings?.publishHighlights}
            disabled={!settings}
            onChange={(event) => void setPublishHighlights(event.target.checked)}
          />
          <span>
            <strong>{t("انتشار «مهم‌ها» در بستهٔ آهنگ", "Publish highlights in song packs")}</strong>
            <span className="tiny muted settings-check-hint">
              {t(
                "فهرست مرتب مهم‌ترین واژه‌ها، گرامرها، اصطلاح‌ها و جمله‌های هر آهنگ را در lesson.json می‌نویسد. فقط وقتی روشن کنید که نسخهٔ اندرویدی که «مهم‌ها» را می‌شناسد (0.1.6 به بعد) منتشر شده باشد؛ نسخه‌های قبلی بستهٔ دارای این بخش را نصب نمی‌کنند. خاموش باشد، انتخاب‌ها فقط در پروژه و پیش‌نویس می‌مانند.",
                "Writes each song's ordered list of key words, grammar, idioms and sentences into lesson.json. Turn it on only once the Android build that knows highlights (0.1.6+) is out; older builds refuse a pack that carries it. While off, the selection stays in the project and the draft only.",
              )}
            </span>
          </span>
        </label>
        <label className="row gap-sm settings-check">
          <input
            type="checkbox"
            checked={!!settings?.embedReleaseInLesson}
            disabled={!settings}
            onChange={(event) => void setEmbedRelease(event.target.checked)}
          />
          <span>
            <strong>{t("نسخه داخل lesson.json بستهٔ آهنگ", "Version inside the song pack's lesson.json")}</strong>
            <span className="tiny muted settings-check-hint">
              {t(
                "بسته‌های آهنگ دیگر latest.json ندارند؛ نسخه همیشه در نام فایل (v000007-…) است. با روشن‌کردن این گزینه، بخش release (شمارهٔ نسخه، نسخهٔ نمایشی و زمان انتشار) داخل lesson.json رمزشده هم نوشته می‌شود. فقط وقتی روشن کنید که نسخهٔ اندرویدی که release را می‌شناسد منتشر شده باشد؛ نسخه‌های تا 0.1.6 بستهٔ دارای این بخش را نصب نمی‌کنند. ریتاک تغییری نمی‌کند.",
                "Song packs no longer have a latest.json; the version is always in the file name (v000007-…). Turning this on also writes a release block (version code, display version, release time) inside the encrypted lesson.json. Turn it on only once the Android build that knows release is out; builds up to 0.1.6 refuse a pack that carries it. ReeTalk is unchanged.",
              )}
            </span>
          </span>
        </label>
        <label className="row gap-sm settings-check">
          <input
            type="checkbox"
            checked={!!settings?.publishStoryWordLinks}
            disabled={!settings}
            onChange={(event) => void setStoryWordLinks(event.target.checked)}
          />
          <span>
            <strong>{t("واژه‌های آهنگ در داستان (پررنگ)", "Song words in the story (bold)")}</strong>
            <span className="tiny muted settings-check-hint">
              {t(
                "برای هر واژهٔ داستان که از متن آهنگ آمده، lexemeId را در words[] داستانِ lesson.json می‌نویسد تا اندروید آن را پررنگ نشان دهد. فقط وقتی روشن کنید که نسخهٔ اندرویدی که این فیلد را می‌شناسد منتشر شده باشد؛ نسخه‌های قبلی بستهٔ دارای این فیلد را نصب نمی‌کنند. خاموش باشد، پیوندها فقط در پروژه و پیش‌نویس می‌مانند و پیش‌نمایش استودیو همچنان پررنگ نشان می‌دهد.",
                "For every story word borrowed from the song lyrics, writes its lexemeId into the story words[] of lesson.json so Android draws it bold. Turn it on only once the Android build that knows this field is out; older builds refuse a pack that carries it. While off, the links stay in the project and the draft, and the Studio preview still shows them bold.",
              )}
            </span>
          </span>
        </label>
        <div className="row gap-sm">
          <Button variant="primary" onClick={() => void save()} disabled={busy}>
            {t("ذخیره", "Save")}
          </Button>
        </div>
      </Section>

      <Section title={t("دربارهٔ برنامه", "About")}>
        <div className="about">
          <img src="./logo.png" alt="Reedance" className="about-logo" />
          <div>
            <h3>Reedance Studio</h3>
            <p className="muted tiny">
              {t(
                "ورود پیش‌نویس، انتخاب صوت، سینک لیریک و ساخت بستهٔ .rdpack با یک دکمه.",
                "Import a draft, choose audio, sync lyrics and build a .rdpack with one button.",
              )}
            </p>
          </div>
        </div>
        <KeyValue
          items={[
            { label: t("نسخه", "version"), value: `v${info?.version ?? "—"}` },
            { label: "Electron", value: info?.electron ?? "—", mono: true },
            { label: t("دادهٔ محلی", "local data"), value: <Mono>{info?.dataDir ?? "—"}</Mono> },
            { label: t("پوشهٔ خروجی", "output"), value: <Mono>{info?.archiveDir ?? "—"}</Mono> },
            { label: t("ساخته", "built"), value: info ? formatDate(new Date().toISOString()) : "—" },
          ]}
        />
        <p className="tiny hydro-line">
          developed with <span aria-hidden="true">❤️</span> by <strong>HYDRO team</strong>
        </p>
      </Section>
    </div>
  );
}
