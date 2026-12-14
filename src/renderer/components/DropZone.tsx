import React, { useEffect, useRef, useState } from "react";
import { useLang } from "../i18n";
import { useToast } from "./ui";
import { REEVIEW_VIDEO_EXTENSIONS } from "@shared/reeviewMedia";

/**
 * Drag & drop of files from the computer onto a designated area (1.0.19).
 *
 * A zone accepts one kind of file. While files are dragged over it, it shows
 * an overlay that says what will happen ("drop to replace the audio") or that
 * the file type is not accepted here. On drop, the first file with an allowed
 * extension is handed to `onFile`; the preload turns it into a path and the
 * main process validates it again. Zones can be nested (the cover inside the
 * audio section): the innermost zone under the pointer wins.
 */
export type DropKind = "audio" | "image" | "draft" | "video" | "intake";

const SPECS: Record<DropKind, { extensions: readonly string[]; mime: (type: string) => boolean }> = {
  audio: {
    extensions: ["mp3", "m4a", "wav"],
    mime: (type) => /^audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|wav|wave|x-wav|vnd\.wave)$/.test(type),
  },
  image: {
    extensions: ["jpg", "jpeg", "png", "webp"],
    mime: (type) => /^image\/(jpeg|png|webp)$/.test(type),
  },
  draft: {
    extensions: ["json"],
    mime: (type) => type === "application/json",
  },
  // Library page (1.0.55): a draft, or a work package (.rdwork, no registered MIME type).
  intake: {
    extensions: ["json", "rdwork"],
    mime: (type) => type === "application/json" || type === "application/octet-stream",
  },
  // ReeView film: every common format (1.0.52); the bundled ffmpeg reads what Chromium cannot.
  video: {
    extensions: [...REEVIEW_VIDEO_EXTENSIONS],
    // .ts/.rmvb/.mxf often come without a video/ MIME type; the extension decides on drop.
    mime: (type) => !/^(image|audio|text\/plain$)/.test(type) && type !== "application/json",
  },
};

/** Inline icons (font-independent): music note, picture, document, not-allowed. */
function DropIcon({ kind }: { kind: DropKind | "reject" }): React.ReactElement {
  const common = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (kind === "audio") {
    return (
      <svg {...common}>
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
    );
  }
  if (kind === "image") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-5-5L5 21" />
      </svg>
    );
  }
  if (kind === "video") {
    return (
      <svg {...common}>
        <rect x="2" y="5" width="15" height="14" rx="2" />
        <path d="m17 10 5-3v10l-5-3z" />
      </svg>
    );
  }
  if (kind === "draft" || kind === "intake") {
    return (
      <svg {...common}>
        <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
        <path d="M14 3v6h6M12 18v-6M9 15l3 3 3-3" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.7 5.7 12.6 12.6" />
    </svg>
  );
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function acceptsFile(kind: DropKind, name: string): boolean {
  return SPECS[kind].extensions.includes(extensionOf(name));
}

export function dropExtensions(kind: DropKind): readonly string[] {
  return SPECS[kind].extensions;
}

function hasFiles(event: React.DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/**
 * During the drag only MIME types are visible (names come with the drop).
 * Unknown/empty types are given the benefit of the doubt.
 */
function dragVerdict(kind: DropKind, event: React.DragEvent): "accept" | "reject" {
  const items = Array.from(event.dataTransfer?.items ?? []).filter((item) => item.kind === "file");
  if (items.length === 0) return "accept";
  return items.some((item) => !item.type || SPECS[kind].mime(item.type)) ? "accept" : "reject";
}

export function DropZone({
  kind,
  onFile,
  disabled,
  label,
  className,
  children,
}: {
  kind: DropKind;
  onFile: (file: File) => void;
  disabled?: boolean;
  /** What dropping does, e.g. "Drop to replace the audio". */
  label: string;
  className?: string;
  children: React.ReactNode;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [state, setState] = useState<"idle" | "accept" | "reject">("idle");
  const depth = useRef(0);
  const spec = SPECS[kind];
  const list = spec.extensions.map((extension) => `.${extension}`).join("، ");

  useEffect(() => {
    // A drag that ends outside the window never sends dragleave to the zone.
    const reset = (): void => {
      depth.current = 0;
      setState("idle");
    };
    window.addEventListener("dragend", reset, true);
    window.addEventListener("drop", reset, true);
    return () => {
      window.removeEventListener("dragend", reset, true);
      window.removeEventListener("drop", reset, true);
    };
  }, []);

  const onDragEnter = (event: React.DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    depth.current += 1;
    setState(disabled ? "reject" : dragVerdict(kind, event));
  };
  const onDragOver = (event: React.DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = disabled || state === "reject" ? "none" : "copy";
  };
  const onDragLeave = (event: React.DragEvent): void => {
    if (!hasFiles(event)) return;
    event.stopPropagation();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setState("idle");
  };
  const onDrop = (event: React.DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    depth.current = 0;
    setState("idle");
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    const file = files.find((item) => acceptsFile(kind, item.name));
    if (!file) {
      toast.push(
        t(`این نوع فایل اینجا پذیرفته نمی‌شود. فقط ${list}`, `This file type is not accepted here. Only ${spec.extensions.map((e) => `.${e}`).join(", ")}`),
        "warn",
      );
      return;
    }
    if (files.length > 1) {
      toast.push(t(`فقط یک فایل برداشته شد: ${file.name}`, `Only one file was used: ${file.name}`), "info");
    }
    onFile(file);
  };

  return (
    <div
      className={`dropzone dropzone-${kind}${state !== "idle" ? ` is-${state}` : ""}${className ? ` ${className}` : ""}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {children}
      {state !== "idle" ? (
        <div className="dropzone-overlay" aria-hidden="true">
          <span className="dropzone-icon">
            <DropIcon kind={state === "reject" ? "reject" : kind} />
          </span>
          <strong>{state === "reject" ? (disabled ? t("الان قابل رهاکردن نیست", "Not available right now") : t("این نوع فایل اینجا پذیرفته نمی‌شود", "This file type is not accepted here")) : label}</strong>
          <span className="tiny" dir="ltr">
            {spec.extensions.map((extension) => `.${extension}`).join("  ")}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * While files are dragged anywhere over the window, mark the document so all
 * drop zones advertise themselves, and refuse drops outside the zones (the
 * main window also has navigateOnDragDrop disabled).
 */
export function useFileDragHint(): void {
  useEffect(() => {
    let depth = 0;
    const root = document.documentElement;
    const isFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const clear = (): void => {
      depth = 0;
      root.classList.remove("is-dragging-files");
    };
    const onEnter = (event: DragEvent): void => {
      if (!isFiles(event)) return;
      depth += 1;
      root.classList.add("is-dragging-files");
    };
    const onLeave = (event: DragEvent): void => {
      if (!isFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0 || event.relatedTarget === null) clear();
    };
    const onOver = (event: DragEvent): void => {
      if (!isFiles(event)) return;
      // Reached the window: not over a zone (zones stop the event).
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    };
    const onDrop = (event: DragEvent): void => {
      if (isFiles(event)) event.preventDefault();
      clear();
    };
    // Capture for enter/leave so the counter sees every element; bubble for
    // over/drop so zones get the first word.
    window.addEventListener("dragenter", onEnter, true);
    window.addEventListener("dragleave", onLeave, true);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("drop", clear, true);
    window.addEventListener("dragend", clear);
    return () => {
      window.removeEventListener("dragenter", onEnter, true);
      window.removeEventListener("dragleave", onLeave, true);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("drop", clear, true);
      window.removeEventListener("dragend", clear);
      clear();
    };
  }, []);
}
