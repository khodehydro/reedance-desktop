import React, { useEffect, useState } from "react";
import { api } from "../api";
import { useLang } from "../i18n";

/** Three-star sparkle mark (inline SVG: crisp at any DPI, inherits colour). */
export function SparkleIcon({ size = 18 }: { size?: number }): React.ReactElement {
  return (
    <svg className="ai-sparkle" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        className="ai-sparkle-main"
        d="M10 2.5c.4 3.9 2.6 6.1 6.5 6.5-3.9.4-6.1 2.6-6.5 6.5-.4-3.9-2.6-6.1-6.5-6.5 3.9-.4 6.1-2.6 6.5-6.5Z"
        fill="currentColor"
      />
      <path className="ai-sparkle-small" d="M18.5 13c.25 2.2 1.3 3.25 3.5 3.5-2.2.25-3.25 1.3-3.5 3.5-.25-2.2-1.3-3.25-3.5-3.5 2.2-.25 3.25-1.3 3.5-3.5Z" fill="currentColor" />
      <circle className="ai-sparkle-dot" cx="5" cy="19" r="1.6" fill="currentColor" />
    </svg>
  );
}

/**
 * Entry point of the Whisper auto-sync on the story and ReeTalk timelines
 * (1.0.19 redesign): a gradient pill with an animated sparkle, the engine name
 * and a live readiness chip — "ready" once the large-v3 model is on disk,
 * otherwise the one-time download size.
 */
export function AiSyncButton({
  onClick,
  title,
  disabled,
  refreshKey,
}: {
  onClick: () => void;
  title: string;
  disabled?: boolean;
  /** Change it to re-read the model status (e.g. after the dialog closes). */
  refreshKey?: unknown;
}): React.ReactElement {
  const { t } = useLang();
  const [ready, setReady] = useState<boolean | null>(null);
  const [sizeGb, setSizeGb] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api.autoSync
      .status()
      .then((status) => {
        if (!active) return;
        const best = status.models.find((model) => model.recommended) ?? status.models[0];
        setReady(status.models.some((model) => model.downloaded));
        setSizeGb(best ? (best.bytes / 1e9).toFixed(1) : null);
      })
      .catch(() => {
        if (active) setReady(null);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <button type="button" className="ai-sync-btn" onClick={onClick} disabled={disabled} title={title}>
      <span className="ai-sync-glow" aria-hidden="true" />
      <span className="ai-sync-icon">
        <SparkleIcon />
      </span>
      <span className="ai-sync-text">
        <span className="ai-sync-label">{t("سینک خودکار با هوش مصنوعی", "Auto-sync with AI")}</span>
        <span className="ai-sync-sub" dir="ltr">
          Whisper large-v3 · offline
        </span>
      </span>
      {ready !== null ? (
        <span className={`ai-sync-chip ${ready ? "is-ready" : "is-download"}`}>
          <span className="ai-sync-dot" aria-hidden="true" />
          {ready ? (
            t("آماده", "Ready")
          ) : sizeGb ? (
            <>
              {t("دانلود", "Download")} <bdi dir="ltr">{sizeGb} GB</bdi>
            </>
          ) : (
            t("نیاز به مدل", "Needs model")
          )}
        </span>
      ) : null}
    </button>
  );
}
