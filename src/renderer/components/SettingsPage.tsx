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
            "بستهٔ آهنگ همیشه این‌ها را دارد: «مهم‌ها» (و Bold واژه‌های مهم در لیریک)، نسخه داخل lesson.json (release) و واژه‌های آهنگ در داستان (lexemeId، Bold). نسخهٔ اندرویدی که بسته را نصب می‌کند باید این قرارداد را بشناسد.",
            "Song packs always carry: highlights (and bold key words in the lyrics), the version inside lesson.json (release) and the song words in the story (lexemeId, bold). The Android build that installs the pack must know this contract.",
          )}
        </p>
        <div className="settings-class-publish">
          <Toggle
            checked={!!settings?.publishClass}
            disabled={!settings}
            onChange={(value) =>
              void api.settings
                .set({ publishClass: value })
                .then((next) => {
                  onSettings(next);
                  toast.push(
                    value
                      ? t(
                          "انتشار کلاس روشن شد: کلاس‌های کامل در خروجی بعدی داخل بسته می‌روند.",
                          "Class publishing is on: complete classes go into the next export.",
                        )
                      : t("انتشار کلاس خاموش شد: بسته‌ها بدون کلاس ساخته می‌شوند.", "Class publishing is off: packs are built without the class."),
                    "ok",
                  );
                })
                .catch((error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"))
            }
            label={t("انتشار کلاس در بسته", "Publish the class in the pack")}
            hint={t(
              "روشن: اگر کلاس آهنگ کامل باشد (بدون خطا، با دو فایل صدا و زمان همهٔ تکه‌ها)، کلاس و دو صدایش داخل بسته می‌روند. کلاس ناقص هیچ‌وقت جلوی خروجی را نمی‌گیرد. فقط وقتی روشن کنید که نسخهٔ اندرویدِ پشتیبان کلاس منتشر شده باشد؛ نسخه‌های قدیمی بستهٔ دارای کلاس را نصب نمی‌کنند.",
              "On: when a song's class is complete (no errors, both recordings, every segment timed) the class and its two recordings go into the pack. An incomplete class never blocks the export. Turn this on only once the Android build that supports classes is released; older builds refuse packs with a class.",
            )}
          />
        </div>
        <div className="settings-class-publish">
          <Toggle
            checked={!!settings?.publishVoices}
            disabled={!settings}
            onChange={(value) =>
              void api.settings
                .set({ publishVoices: value })
                .then((next) => {
                  onSettings(next);
                  toast.push(
                    value
                      ? t(
                          "انتشار ویس‌ها روشن شد: ویس‌های کامل در خروجی بعدی داخل بسته می‌روند.",
                          "Voices publishing is on: complete voices go into the next export.",
                        )
                      : t("انتشار ویس‌ها خاموش شد: بسته‌ها بدون ویس ساخته می‌شوند.", "Voices publishing is off: packs are built without the voices."),
                    "ok",
                  );
                })
                .catch((error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"))
            }
            label={t("انتشار ویس‌ها در بسته", "Publish the teacher voices in the pack")}
            hint={t(
              "روشن: اگر ویس‌های آهنگ کامل باشند (بدون خطا، نام و جنسیت مدرس، و صدای همهٔ باکس‌ها)، بخش voices و یک فایل صدا برای هر باکس (voice-v-N.mp3) داخل بسته می‌روند. ویس ناقص هیچ‌وقت جلوی خروجی را نمی‌گیرد. فقط وقتی روشن کنید که نسخهٔ اندرویدِ پشتیبان ویس‌ها منتشر شده باشد؛ نسخه‌های قدیمی بستهٔ دارای ویس را نصب نمی‌کنند.",
              "On: when a song's voices are complete (no errors, teacher name and gender, audio for every box) the voices section and one audio file per box (voice-v-N.mp3) go into the pack. Incomplete voices never block the export. Turn this on only once the Android build that supports voices is released; older builds refuse packs with voices.",
            )}
          />
        </div>
        <div className="settings-class-publish">
          <Toggle
            checked={!!settings?.publishAccess}
            disabled={!settings}
            onChange={(value) =>
              void api.settings
                .set({ publishAccess: value })
                .then((next) => {
                  onSettings(next);
                  toast.push(
                    value
                      ? t(
                          "نوشتن نوع دسترسی روشن شد: خروجی بعدی رایگان یا پریمیوم بودن را داخل بسته می‌نویسد.",
                          "Writing the access tier is on: the next export writes free / premium into the pack.",
                        )
                      : t("نوشتن نوع دسترسی خاموش شد: انتخاب فقط در استودیو ثبت می‌شود.", "Writing the access tier is off: the choice is kept in the studio only."),
                    "ok",
                  );
                })
                .catch((error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"))
            }
            label={t("نوشتن نوع دسترسی (رایگان / پریمیوم) داخل بسته", "Write the access tier (free / premium) into the pack")}
            hint={t(
              "روشن: lesson.json، dialogue.json و reeview.json یک بلوک access با tier برابر free یا premium می‌گیرند و انتخاب نوع دسترسی پیش از هر خروجی لازم است. اپ اندروید با آن، بستهٔ پریمیوم و همهٔ واژه‌ها و کارت‌هایش را وقتی اشتراک تمام شود، حتی آفلاین، قفل می‌کند. فقط وقتی روشن کنید که نسخهٔ اندرویدی که access را می‌خواند منتشر شده باشد؛ نسخه‌های قدیمی بستهٔ دارای access را نصب نمی‌کنند.",
              "On: lesson.json, dialogue.json and reeview.json get an access block with tier free or premium, and a choice is required before every export. With it the Android app locks a premium pack — and all of its words and cards — when the subscription ends, even offline. Turn this on only once the Android build that reads access is released; older builds refuse packs with access.",
            )}
          />
        </div>
        <div className="settings-class-publish">
          <Toggle
            checked={!!settings?.publishPractice}
            disabled={!settings}
            onChange={(value) =>
              void api.settings
                .set({ publishPractice: value })
                .then((next) => {
                  onSettings(next);
                  toast.push(
                    value
                      ? t(
                          "انتشار تمرین‌های نسخهٔ ۲ روشن شد: سؤال‌های شنیداری و گفتاری، «گوش بده و کامل کن» و «گوش بده و بخون» در خروجی بعدی داخل بسته می‌روند.",
                          "Practice v2 publishing is on: listening and speaking questions, listen-and-fill and listen-and-say go into the next export.",
                        )
                      : t("انتشار تمرین‌های نسخهٔ ۲ خاموش شد: بسته مثل قبل و بدون آن‌ها ساخته می‌شود.", "Practice v2 publishing is off: packs are built as before, without them."),
                    "ok",
                  );
                })
                .catch((error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"))
            }
            label={t("انتشار تمرین‌های نسخهٔ ۲ (سؤال شنیداری، گفتاری و بازی‌ها) در بسته", "Publish practice v2 (listening, speaking questions and games) in the pack")}
            hint={t(
              "روشن: سؤال‌های شنیداری (با خط‌ها و زمان دقیق کلیپ)، سؤال‌های گفتاری، تکه‌های غلط و فارسی سؤال‌های ساخت جمله، «گوش بده و کامل کن» (gapFill) و «گوش بده و بخون» (echo) داخل lesson.json می‌روند و اپ هیچ سؤالی خودش نمی‌سازد. خاموش: این‌ها فقط در پیش‌نویس می‌مانند. فقط وقتی روشن کنید که نسخهٔ اندرویدی که این‌ها را می‌خواند منتشر شده باشد؛ نسخه‌های قدیمی بستهٔ دارای آن‌ها را نصب نمی‌کنند.",
              "On: listening questions (with their lines and exact clip times), speaking questions, wrong and Persian pieces of order questions, listen-and-fill (gapFill) and listen-and-say (echo) go into lesson.json and the app makes no question of its own. Off: they stay in the draft only. Turn this on only once the Android build that reads them is released; older builds refuse packs with them.",
            )}
          />
        </div>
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
