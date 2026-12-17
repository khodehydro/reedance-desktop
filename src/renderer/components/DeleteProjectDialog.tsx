import React, { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import type { ProjectRemoveOutcome } from "@shared/types";
import { useLang } from "../i18n";
import { Button, Callout, Modal, Toggle } from "./ui";

/** What the delete dialog is about to remove (1.0.73: songs, ReeTalk dialogues, ReeView films). */
export interface DeleteTarget {
  kind: "song" | "reetalk" | "reeview";
  /** The name shown in the dialog. */
  title: string;
  /** songId / dialogueId / movieId. */
  contentId: string;
  /** `<lang>/<id>` inside the archive folder. */
  language: string;
  /** Packs already built for it (the package folder then holds files). */
  exportCount: number;
}

const KIND_LABEL: Record<DeleteTarget["kind"], { fa: string; en: string }> = {
  song: { fa: "آهنگ", en: "song" },
  reetalk: { fa: "مکالمهٔ ری‌تاک", en: "ReeTalk dialogue" },
  reeview: { fa: "فیلم ری‌ویو", en: "ReeView film" },
};

/**
 * Confirm before deleting a project. The project and everything the Studio
 * keeps for it go; the package folder in the archive (packs, catalog.json,
 * cover) goes only when the owner switches it on, because a pack that is
 * already on the server may still be needed.
 */
export function DeleteProjectDialog({
  target,
  allowPackages,
  onCancel,
  onConfirm,
}: {
  target: DeleteTarget | null;
  /** The Operator edition has no packs: no package option there. */
  allowPackages: boolean;
  onCancel: () => void;
  onConfirm: (deletePackages: boolean) => Promise<ProjectRemoveOutcome | void>;
}): React.ReactElement | null {
  const { t } = useLang();
  const [deletePackages, setDeletePackages] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setDeletePackages(false);
    setBusy(false);
  }, [target]);
  if (!target) return null;
  const label = KIND_LABEL[target.kind];
  const folder = `${target.language}\\${target.contentId}`;
  const film = target.kind === "reeview";
  const items = [
    t("متن، زمان‌بندی‌ها، بازبینی و تاریخچهٔ نسخه‌های پروژه", "The project's text, timings, review and revision history"),
    film ? t("کلیپ‌های بریده‌شده و پیش‌نمایش‌ها (فایل خود فیلم دست نمی‌خورد)", "Cut clips and previews (the film file itself is not touched)") : t("صوت‌ها و کاورهای کپی‌شده در استودیو، صداهای معلم و ریلزها (فایل‌های اصلی روی کامپیوتر دست نمی‌خورند)", "Audio and cover copies inside the Studio, teacher voices and reels (your original files are not touched)"),
    target.exportCount > 0
      ? t(`سابقهٔ ${target.exportCount} خروجی در استودیو (نسخه‌ها، انتشار، آمار)`, `The Studio's record of ${target.exportCount} exports (versions, publication, stats)`)
      : null,
  ].filter((item): item is string => !!item);
  const confirm = async (): Promise<void> => {
    setBusy(true);
    try {
      await onConfirm(allowPackages && deletePackages);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={t(`حذف ${label.fa}`, `Delete ${label.en}`)}
      onClose={() => (busy ? undefined : onCancel())}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {t("انصراف", "Cancel")}
          </Button>
          <Button variant="danger" icon={Trash2} disabled={busy} onClick={() => void confirm()}>
            {busy ? t("در حال حذف…", "Deleting…") : deletePackages && allowPackages ? t("حذف پروژه و بسته‌ها", "Delete project and packs") : t("حذف پروژه", "Delete project")}
          </Button>
        </>
      }
    >
      <div className="delete-project">
        <p>
          {t(`«${target.title}» از استودیو حذف می‌شود. این کار برنمی‌گردد.`, `"${target.title}" is deleted from the Studio. This cannot be undone.`)}
        </p>
        <ul className="delete-project-list">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        {allowPackages ? (
          <>
            <Toggle
              checked={deletePackages}
              onChange={setDeletePackages}
              label={t("پوشهٔ بسته‌ها هم حذف شود", "Also delete the package folder")}
              hint={t(
                `${folder} داخل پوشهٔ خروجی: همهٔ نسخه‌های .rdpack، catalog.json و کاور${target.kind === "reetalk" ? " و کاورهای ساخته‌شده" : ""}.`,
                `${folder} inside the archive folder: every .rdpack version, catalog.json and the cover${target.kind === "reetalk" ? " and generated covers" : ""}.`,
              )}
            />
            {deletePackages ? (
              <Callout tone="warn" title={t("بسته‌های روی سرور", "Packs on the server")}>
                {t(
                  "اگر نسخه‌ای از این بسته روی سرور است، قبل از حذف یک کپی نگه دارید: بستهٔ حذف‌شده با همان نسخه دوباره ساخته نمی‌شود مگر محتوا دقیقاً همان باشد.",
                  "If a version of this pack is on the server, keep a copy first: a deleted pack is rebuilt under the same version only from exactly the same content.",
                )}
              </Callout>
            ) : (
              <div className="tiny muted">
                {t(
                  `پوشهٔ ${folder} و فایل‌هایش سر جایشان می‌مانند. اگر بعداً همین شناسه دوباره ساخته شود، نسخه‌ای که در پوشه هست با محتوای دیگر ساخته نمی‌شود؛ نسخهٔ بالاتر بدهید.`,
                  `The folder ${folder} and its files stay. If the same id is built again later, a version already in the folder cannot get other content: give a higher one.`,
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
