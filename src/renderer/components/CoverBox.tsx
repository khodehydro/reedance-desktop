import React, { useState } from "react";
import type { MediaInfo } from "@shared/types";
import { useLang } from "../i18n";
import { formatBytes } from "../format";
import { Button } from "./ui";
import { DropZone } from "./DropZone";

/**
 * Cover preview. The file is stored and exported byte-for-byte (no resize, no
 * re-encode), so the preview shows the real resolution and size and warns when
 * the source itself is small enough to look soft on a phone screen.
 */
export function CoverBox({
  coverUrl,
  media,
  busy,
  onSelect,
  onRemove,
  onDropFile,
  onFromAudio,
}: {
  coverUrl: string | null;
  media: MediaInfo | null | undefined;
  busy: boolean;
  onSelect: () => void;
  onRemove: () => void;
  /** An image dragged from the computer onto the cover (1.0.19). */
  onDropFile?: (file: File) => void;
  /** «کاور از فایل آهنگ» (1.0.63): take the picture from the song file's metadata. Songs only. */
  onFromAudio?: () => void;
}): React.JSX.Element {
  const { t } = useLang();
  const [size, setSize] = useState<{ url: string; width: number; height: number } | null>(null);
  const natural = size && size.url === coverUrl ? size : null;
  const low = natural ? Math.min(natural.width, natural.height) < 512 : false;
  const format = media?.coverMimeType?.replace("image/", "").toUpperCase();
  const box = (
    <div className="cover-box">
      {coverUrl ? (
        <img
          src={coverUrl}
          alt="cover"
          className="cover-preview"
          decoding="async"
          onLoad={(event) => {
            const image = event.currentTarget;
            setSize({ url: coverUrl, width: image.naturalWidth, height: image.naturalHeight });
          }}
        />
      ) : (
        <div className="cover-placeholder">
          <span>COVER</span>
          {onDropFile ? <span className="tiny">{t("تصویر را اینجا بکشید و رها کنید", "Drag & drop an image here")}</span> : null}
        </div>
      )}
      {coverUrl ? (
        <div className={`cover-facts${low ? " is-low" : ""}`} dir="ltr">
          {natural ? <span>{natural.width}×{natural.height}</span> : null}
          {format ? <span>{format}</span> : null}
          {media?.coverBytes ? <span>{formatBytes(media.coverBytes)}</span> : null}
        </div>
      ) : null}
      {coverUrl ? (
        <p className={`cover-note${low ? " is-low" : ""}`}>
          {low
            ? t("تصویر منبع کوچک است؛ برای وضوح بهتر در گوشی، دست‌کم ۱۰۲۴ پیکسل پیشنهاد می‌شود.", "The source image is small; 1024 px or more looks sharper on phones.")
            : t("بدون فشرده‌سازی و تغییر اندازه، با کیفیت اصلی در پکیج قرار می‌گیرد.", "Shipped in the pack at original quality — no resize, no recompression.")}
        </p>
      ) : null}
      <div className="row gap-sm">
        <Button size="sm" variant="ghost" onClick={onSelect} disabled={busy}>
          {media?.coverPath ? t("تعویض کاور", "Replace cover") : t("انتخاب کاور", "Select cover")}
        </Button>
        {onFromAudio ? (
          <Button size="sm" variant="ghost" onClick={onFromAudio} disabled={busy}>
            {t("کاور از فایل آهنگ", "Cover from the song file")}
          </Button>
        ) : null}
        {media?.coverPath ? (
          <Button size="sm" variant="ghost" onClick={onRemove} disabled={busy}>
            {t("حذف", "Remove")}
          </Button>
        ) : null}
      </div>
    </div>
  );
  if (!onDropFile) return box;
  return (
    <DropZone
      kind="image"
      disabled={busy}
      onFile={onDropFile}
      label={media?.coverPath ? t("رها کنید تا کاور جایگزین شود", "Drop to replace the cover") : t("رها کنید تا کاور اضافه شود", "Drop to add the cover")}
      className="dropzone-cover"
    >
      {box}
    </DropZone>
  );
}
