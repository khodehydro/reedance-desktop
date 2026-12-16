import React from "react";
import { Crown, Gift } from "lucide-react";
import type { ContentAccessTier } from "@shared/access";
import { useLang } from "../i18n";
import { Callout, Mono } from "./ui";

/**
 * Free / premium choice of a pack (1.0.59), shown above the export button of
 * songs, ReeTalk dialogues and ReeView films. The choice is stored per content
 * id and always travels inside the content JSON (`access: {tier}`); an export
 * without a choice is refused. The Android app locks a premium pack —
 * and every word / card learned from it — offline when the subscription ends
 * (docs/interop/PREMIUM_ACCESS_ANDROID_FA.md).
 */
export function AccessTierPicker({
  tier,
  onChange,
  contentFile,
  disabled,
}: {
  tier: ContentAccessTier | null;
  onChange: (tier: ContentAccessTier) => void;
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
      tone={tier === null ? "warn" : "ok"}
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
        <p className="tiny muted">
          {t(`داخل ${contentFile} نوشته می‌شود (`, `Written into ${contentFile} (`)}
          <Mono>{`"access": { "tier": "${tier ?? "…"}" }`}</Mono>
          {t(
            "). پنل سایت هنگام بارگذاری بسته همین را می‌خواند و در کاتالوگ نشان می‌دهد. تغییرش فقط با یک خروجی تازه (نسخهٔ بعدی) به اپ می‌رسد.",
            "). The site panel reads it when the pack is uploaded and shows it in the catalog. A change reaches the app only with a new export (the next version).",
          )}
        </p>
      </div>
    </Callout>
  );
}
