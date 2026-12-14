import React from "react";
import { useLang } from "../i18n";
import { Callout } from "../components/ui";

/**
 * Shared by the renderer stubs of the operator app (scripts/edition.mjs):
 * the operator UI never routes to these parts; if it ever did, this is
 * what shows instead of the studio-only screen.
 */
function StudioOnlyNotice(): React.JSX.Element {
  const { t } = useLang();
  return (
    <Callout tone="info">{t("این بخش فقط در Reedance Studio است.", "This part is only in Reedance Studio.")}</Callout>
  );
}

export function studioOnlyComponent<T>(): T {
  return ((): React.JSX.Element => <StudioOnlyNotice />) as unknown as T;
}
