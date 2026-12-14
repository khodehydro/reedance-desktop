import React, { useEffect, useState } from "react";
import { Crown, Gift } from "lucide-react";
import type { ContentAccessTier } from "@shared/access";
import { api } from "../api";
import { useLang } from "../i18n";
import { Callout, Mono, Toggle } from "./ui";

/**
 * Free / premium choice of a pack (1.0.59), shown above the export button of
 * songs, ReeTalk dialogues and ReeView films. The choice is stored per content
 * id; with «write the access tier into the pack» on it travels inside the
 * content JSON (`access: {tier}`) and the Android app locks a premium pack —
 * and every word / card learned from it — offline when the subscription ends
 * (docs/interop/PREMIUM_ACCESS_ANDROID_FA.md).
 */
export function AccessTierPicker({
  tier,
  onChange,
  publish,
  onPublishChange,
  contentFile,
  disabled,
}: {
  tier: ContentAccessTier | null;
  onChange: (tier: ContentAccessTier) => void;
  publish: boolean;
  onPublishChange: (value: boolean) => void;
  /** lesson.json / dialogue.json / reeview.json */
  contentFile: string;
  disabled?: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const option = (value: ContentAccessTier, icon: React.ReactNode, title: string, body: string): React.ReactElement => (
    <button
      type="button"
      role="radio"
      aria-checked={tier === value}
      className={`access-option${tier === value ? " is-on" : ""} access-${value}`}
      disabled={disabled}
      onClick={() => onChange(value)}
    >
      <span className="access-option-head">
        {icon}
        <strong>{title}</strong>
      </span>
      <span className="tiny muted">{body}</span>
    </button>
  );
  return (
    <Callout
      tone={tier === null ? "warn" : publish ? "ok" : "info"}
      title={tier === null ? t("نوع دسترسی این بسته را انتخاب کنید", "Choose the access of this pack") : t("نوع دسترسی بسته", "Pack access")}
    >
      <div className="stack">
        <div className="access-options" role="radiogroup" aria-label={t("نوع دسترسی", "access")}>
          {option(
            "free",
            <Gift size={16} aria-hidden="true" />,
            t("رایگان", "Free"),
            t("برای همه باز است؛ با تمام شدن اشتراک هم قفل نمی‌شود.", "Open for everyone; never locks when a subscription ends."),
          )}
          {option(
            "premium",
            <Crown size={16} aria-hidden="true" />,
            t("پریمیوم (اشتراکی)", "Premium (subscription)"),
            t(
              "فقط با اشتراک فعال باز است. اگر اشتراک تمام شود، همهٔ محتوای این بسته و واژه‌ها و کارت‌های مرورش در اپ قفل می‌شوند، حتی آفلاین، تا تمدید.",
              "Open only with an active subscription. When it ends, all of this pack — and its words and review cards — lock in the app, even offline, until renewal.",
            ),
          )}
        </div>
        <Toggle
          checked={publish}
          onChange={onPublishChange}
          label={t("نوشتن نوع دسترسی داخل بسته", "Write the access tier into the pack")}
          hint={
            publish
              ? t(`${contentFile} یک بلوک access دارد و اپ اندروید از خود بسته می‌خواند.`, `${contentFile} gets an access block; the Android app reads it from the pack.`)
              : t(
                  "خاموش: انتخاب فقط در استودیو ثبت می‌شود و بسته مثل قبل است (برای اپ‌های قدیمی). وقتی نسخهٔ اندرویدی که access را می‌خواند منتشر شد، روشنش کنید.",
                  "Off: the choice is recorded in the studio only and the pack stays as before (for older apps). Turn it on once the Android build that reads access is out.",
                )
          }
        />
        <p className="tiny muted">
          {t("تغییر نوع دسترسی فقط با یک خروجی تازه (نسخهٔ بعدی) به اپ می‌رسد. در پنل سایت، مقدار کاتالوگ باید ", "A change reaches the app only with a new export (the next version). In the site panel the catalog value must be ")}
          <Mono>{tier === "premium" ? "paid" : "free"}</Mono>
          {t(" باشد.", ".")}
        </p>
      </div>
    </Callout>
  );
}

/** Settings → publishAccess, read once and written through (shared by the song, ReeTalk and ReeView export). */
export function usePublishAccess(onError: (message: string) => void): [boolean, (value: boolean) => Promise<void>] {
  const [publish, setPublish] = useState(false);
  useEffect(() => {
    let active = true;
    void api.settings
      .get()
      .then((settings) => active && setPublish(settings.publishAccess === true))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const update = async (value: boolean): Promise<void> => {
    try {
      const next = await api.settings.set({ publishAccess: value });
      setPublish(next.publishAccess === true);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    }
  };
  return [publish, update];
}
