import React, { useEffect, useState } from "react";
import type { AppInfo, Settings, ThemeMode } from "@shared/types";
import { Heart, Monitor, Moon, Sun } from "lucide-react";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatDate } from "../format";
import { Button, Callout, Field, KeyValue, Mono, Section, TextInput, Toggle, useToast } from "./ui";
import { TtsSettingsSection } from "./Tts";
import { ImageSettingsSection } from "./CoverImage";
import { WorkIdentitySection } from "./WorkSecurity";
import { APP_NAME, IS_OPERATOR } from "@shared/edition";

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
  const [operatorName, setOperatorName] = useState(settings?.operatorName ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings) {
      setArchiveDir(settings.archiveDir);
      setOperatorName(settings.operatorName);
    }
  }, [settings]);

  const saveName = async (): Promise<void> => {
    try {
      const next = await api.settings.set({ operatorName });
      onSettings(next);
      setOperatorName(next.operatorName);
      toast.push(t("نام ذخیره شد.", "Name saved."), "ok");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  };

  const save = async (patch: Partial<Settings> = {}): Promise<void> => {
    setBusy(true);
    try {
      const next = await api.settings.set({
        archiveDir,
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
            {IS_OPERATOR
              ? t(
                  "چند تنظیم ساده: نام شما، ظاهر، زبان و کلیدهای Gemini خودتان.",
                  "A few simple settings: your name, appearance, language and your own Gemini keys.",
                )
              : t(
                  "چند تنظیم ساده: ظاهر، زبان، ساخت صدا با Gemini و محل ذخیرهٔ فایل‌های خروجی.",
                  "A few simple settings: appearance, language, Gemini voice generation and where output files are stored.",
                )}
          </p>
        </div>
      </div>

      <Section
        title={IS_OPERATOR ? t("نام اپراتور", "Operator name") : t("نام شما در بستهٔ کار", "Your name in work packages")}
        description={t(
          "این نام با تاریخ در هر «بستهٔ کار» (.rdwork) نوشته می‌شود و موقع ورود بسته در استودیو دیده می‌شود.",
          "This name is written with the date into every work package (.rdwork) and shown when the package is imported in the studio.",
        )}
      >
        <div className="row gap-sm">
          <TextInput value={operatorName} onChange={setOperatorName} dir="auto" placeholder={t("مثلاً سارا احمدی", "e.g. Sara Ahmadi")} />
          <Button size="sm" variant="primary" onClick={() => void saveName()} disabled={!settings || operatorName.trim() === (settings?.operatorName ?? "")}>
            {t("ذخیرهٔ نام", "Save name")}
          </Button>
        </div>
      </Section>

      <WorkIdentitySection />

      <Section title={t("ظاهر", "Appearance")}>
        <div className="theme-cards">
          {(
            [
              { id: "dark" as ThemeMode, fa: "تیره", en: "Dark", icon: <Moon size={18} aria-hidden="true" /> },
              { id: "light" as ThemeMode, fa: "روشن", en: "Light", icon: <Sun size={18} aria-hidden="true" /> },
              { id: "system" as ThemeMode, fa: "مطابق سیستم", en: "System", icon: <Monitor size={18} aria-hidden="true" /> },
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

      {IS_OPERATOR ? null : <Section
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
        </div>
        <p className="tiny muted">
          {t(
            "هر بسته همیشه همهٔ بخش‌هایش را دارد و کلیدی برای خاموش کردنشان نیست: «مهم‌ها» و Bold واژه‌های مهم، نسخه داخل lesson.json (release)، واژه‌های آهنگ در داستان، ویس‌های مدرس و سؤال‌هایشان (وقتی کامل‌اند)، نوع دسترسی رایگان / پریمیوم (پیش از هر خروجی انتخاب می‌شود) و همهٔ سؤال‌ها و تمرین‌ها (شنیداری، گفتاری، «گوش بده و کامل کن»، «گوش بده و بخون»). اپ اندروید هیچ سؤالی خودش نمی‌سازد.",
            "Every pack always carries all of its parts; there is no switch to leave them out: highlights and bold key words, the version inside lesson.json (release), the song words in the story, the teacher voices and their questions (when complete), the free / premium access tier (chosen before every export) and every question and practice (listening, speaking, listen-and-fill, listen-and-say). The Android app makes no question of its own.",
          )}
        </p>
        <div className="row gap-sm">
          <Button variant="primary" onClick={() => void save()} disabled={busy}>
            {t("ذخیره", "Save")}
          </Button>
        </div>
      </Section>}

      <Section title={t("دربارهٔ برنامه", "About")}>
        <div className="about">
          <img src="./logo.png" alt="Reedance" className="about-logo" />
          <div>
            <h3>{APP_NAME}</h3>
            <p className="muted tiny">
              {IS_OPERATOR ? t(
                "ورود پیش‌نویس آهنگ، صوت و کاور، سینک لیریک و داستان، Gemini و Whisper، ویس‌ها و شبیه‌ساز؛ و در پایان یک «بستهٔ کار» برای استودیو.",
                "Import the song draft, audio and cover, sync lyrics and story, Gemini and Whisper, voices and simulators; and finally one work package for the studio.",
              ) : t(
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
            ...(IS_OPERATOR ? [] : [{ label: t("پوشهٔ خروجی", "output"), value: <Mono>{info?.archiveDir ?? "—"}</Mono> }]),
            { label: t("ساخته", "built"), value: info ? formatDate(new Date().toISOString()) : "—" },
          ]}
        />
        <p className="tiny hydro-line">
          developed with <Heart size={12} fill="currentColor" className="heart" aria-label="love" /> by <strong>HYDRO team</strong>
        </p>
      </Section>
    </div>
  );
}
