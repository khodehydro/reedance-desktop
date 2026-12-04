import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  IMAGE_MODELS,
  GENERATED_COVERS,
  SCENE_TEXT_MODEL,
  buildCoverPrompt,
  imagePrice,
  sizeFor,
  type CoverCandidate,
  type CoverPlan,
  type ImageModelId,
  type ImageProgressEvent,
  type ImageSize,
  type ImageStatus,
} from "@shared/image";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes } from "../format";
import { AddKeysForm, KeyList, errorText, useKeyStatus } from "./ApiKeys";
import { GeminiIcon } from "./Tts";
import { Badge, Button, Callout, Field, Modal, Section, Spinner, TextArea, useToast } from "./ui";

/* ReeTalk cover illustrations with Gemini image models (Studio 1.0.22). */

const usd = (value: number): string => `$${value.toFixed(value < 0.1 ? 3 : 2)}`;

function useImageStatus(): [ImageStatus | null, (status: ImageStatus) => void] {
  const [status, setStatus] = useState<ImageStatus | null>(null);
  useEffect(() => {
    let active = true;
    void api.image
      .status()
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return [status, setStatus];
}

function ModelPicker({ status, onStatus, disabled }: { status: ImageStatus | null; onStatus: (status: ImageStatus) => void; disabled?: boolean }): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const model = status?.model ?? IMAGE_MODELS[0].id;
  const size = status?.size ?? "2K";
  const set = async (options: { model?: ImageModelId; size?: ImageSize }): Promise<void> => {
    try {
      onStatus(await api.image.setOptions(options));
    } catch (error) {
      toast.push(errorText(error), "bad");
    }
  };
  const sizes = (IMAGE_MODELS.find((entry) => entry.id === model)?.sizes ?? ["1K"]) as readonly ImageSize[];
  return (
    <div className="cover-gen-models">
      <div className="theme-cards tts-model-cards">
        {IMAGE_MODELS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            disabled={disabled}
            className={`theme-card${model === entry.id ? " theme-card-active" : ""}`}
            onClick={() => void set({ model: entry.id })}
          >
            <span className="theme-card-icon">
              <GeminiIcon size={16} />
            </span>
            <strong dir="ltr">{entry.label}</strong>
            <span className="tiny">{lang === "fa" ? entry.fa : entry.en}</span>
            <span className="tiny muted" dir="ltr">
              {(entry.sizes as readonly ImageSize[]).map((value) => `${value} ${usd(imagePrice(entry.id, value))}`).join(" · ")}
            </span>
          </button>
        ))}
      </div>
      <div className="row gap-sm cover-gen-sizes">
        <span className="tiny muted">{t("وضوح", "Resolution")}</span>
        {(["1K", "2K"] as const).map((value) => (
          <Button
            key={value}
            size="sm"
            variant={sizeFor(model, size) === value ? "primary" : "ghost"}
            disabled={disabled || !sizes.includes(value)}
            onClick={() => void set({ size: value })}
          >
            <bdi dir="ltr">
              {value} · {value === "1K" ? "1280×768" : "2560×1536"}
            </bdi>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Settings → "Gemini cover images". */
export function ImageSettingsSection(): React.ReactElement {
  const { t } = useLang();
  const [keys, setKeys] = useKeyStatus("image");
  const [status, setStatus] = useImageStatus();
  return (
    <Section
      title={t("ساخت تصویر کاور با \u2066Gemini\u2069", "Gemini cover images")}
      description={t(
        "برای مکالمه‌های ReeTalk یک تصویر کاور ۵:۳ به سبک ثابت استودیو (گواش زاویه‌دار و سل‌شیدینگ، دو گوینده، بدون هیچ متن) ساخته می‌شود. کلیدهای تصویر جدا از کلیدهای صدا نگه داشته می‌شوند.",
        "ReeTalk dialogues get a 5:3 cover illustration in the studio's fixed style (angular gouache and cel-shading, the two speakers, no text). Image keys are kept separately from speech keys.",
      )}
    >
      <Field label={t("کلیدهای API برای تصویر", "API keys for images")} wide>
        <KeyList kind="image" status={keys} onStatus={setKeys} />
      </Field>
      <Field
        label={t("مدل تصویر", "image model")}
        hint={t(
          "قیمت‌ها برای هر تصویر است و از حساب گوگلِ کلید کم می‌شود. نوشتن «صحنه» با مدل متنی رایگان انجام می‌شود.",
          "Prices are per image and billed to the key's Google account. Writing the scene uses a free text model.",
        )}
        wide
      >
        <ModelPicker status={status} onStatus={setStatus} />
      </Field>
    </Section>
  );
}

export function CoverGenerateButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }): React.ReactElement {
  const { t } = useLang();
  return (
    <button type="button" className="ai-sync-btn tts-btn cover-gen-btn" onClick={onClick} disabled={disabled}>
      <span className="ai-sync-glow" aria-hidden="true" />
      <span className="ai-sync-icon">
        <GeminiIcon />
      </span>
      <span className="ai-sync-text">
        <span className="ai-sync-label">{t("ساخت تصویر با Gemini", "Generate cover with Gemini")}</span>
        <span className="ai-sync-sub" dir="ltr">
          Nano Banana · 5:3 · no text
        </span>
      </span>
    </button>
  );
}

function progressText(event: ImageProgressEvent | null, t: (fa: string, en: string) => string): string {
  if (!event) return t("ارسال درخواست…", "Sending the request…");
  switch (event.phase) {
    case "scene":
      return t("خواندن گفت‌وگو و نوشتن صحنه…", "Reading the dialogue and writing the scene…");
    case "request":
      return event.keySlot !== undefined ? t("ساخت تصویر… (معمولاً ۱۰ تا ۳۰ ثانیه)", "Drawing… (usually 10–30 s)") : t("ارسال درخواست…", "Sending the request…");
    case "wait":
      return t(`محدودیت تعداد درخواست؛ ${event.waitSeconds ?? "?"} ثانیه صبر…`, `Rate limit — waiting ${event.waitSeconds ?? "?"} s…`);
    case "switch":
      return event.reason === "denied"
        ? t("این کلید به مدل تصویر دسترسی ندارد (احتمالاً پرداخت فعال نیست)؛ کلید بعدی…", "This key has no access to the image model (billing off?) — trying the next key…")
        : event.reason === "invalid"
          ? t("کلید نامعتبر بود؛ کلید بعدی…", "Key rejected — trying the next key…")
          : t("سقف این کلید پر شد؛ کلید بعدی…", "This key hit its limit — trying the next key…");
    case "crop":
      return t("برش به ۵:۳ و ذخیره…", "Cutting to 5:3 and saving…");
    default:
      return "";
  }
}

interface ShownCandidate extends CoverCandidate {
  url: string;
}

export function CoverGenerateDialog({
  open,
  onClose,
  projectId,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  /** Called after the image became the cover (reload the project). */
  onApplied: () => Promise<void> | void;
}): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const [keys, setKeys] = useKeyStatus("image");
  const [status, setStatus] = useImageStatus();
  const [plan, setPlan] = useState<CoverPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [scene, setScene] = useState("");
  const [editPrompt, setEditPrompt] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<"scene" | "image" | "apply" | null>(null);
  const [progress, setProgress] = useState<ImageProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ShownCandidate[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setPlan(null);
    setPlanError(null);
    setError(null);
    setEditPrompt(false);
    void api.image
      .plan(projectId)
      .then((value) => {
        if (!active) return;
        setPlan(value);
        setScene(value.scene);
      })
      .catch((reason) => active && setPlanError(errorText(reason)));
    void api.keys.status("image").then((value) => active && setKeys(value)).catch(() => undefined);
    void api.image.status().then((value) => active && setStatus(value)).catch(() => undefined);
    const off = api.image.onProgress((event) => setProgress(event));
    return () => {
      active = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectId]);

  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const autoPrompt = useMemo(() => (plan ? buildCoverPrompt(scene, plan.cast) : ""), [plan, scene]);
  const model = status?.model ?? IMAGE_MODELS[0].id;
  const size = sizeFor(model, status?.size ?? "2K");
  const price = imagePrice(model, size);
  const hasKeys = (keys?.keys.length ?? 0) > 0;
  const canWriteScene = hasKeys || (status?.ttsKeys ?? 0) > 0;
  const selected = candidates.find((candidate) => candidate.token === chosen) ?? null;

  if (!open) return null;

  const writeScene = async (): Promise<void> => {
    setBusy("scene");
    setError(null);
    setProgress({ phase: "scene" });
    try {
      const result = await api.image.writeScene(projectId);
      setScene(result.scene);
      setEditPrompt(false);
      toast.push(t("صحنه از روی گفت‌وگو نوشته شد؛ اگر لازم است ویرایشش کنید.", "Scene written from the dialogue — edit it if needed."), "ok");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const generate = async (): Promise<void> => {
    setBusy("image");
    setError(null);
    setProgress(null);
    try {
      const result = await api.image.generate(projectId, { scene, prompt: editPrompt ? prompt : undefined });
      const url = URL.createObjectURL(new Blob([result.data], { type: "image/jpeg" }));
      urls.current.push(url);
      setCandidates((current) => [{ ...result, url }, ...current]);
      setChosen(result.token);
      window.setTimeout(() => resultRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" }), 60);
      setPlan((current) => (current ? { ...current, sceneSaved: true } : current));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const apply = async (): Promise<void> => {
    if (!selected) return;
    setBusy("apply");
    try {
      await api.image.apply(projectId, selected.token);
      await onApplied();
      toast.push(t("تصویر به‌عنوان کاور ثبت شد و cover.jpg در پوشهٔ پکیج به‌روز شد.", "The image is now the cover; cover.jpg in the package folder is updated."), "ok");
      onClose();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
    }
  };

  const close = (): void => {
    if (busy === "image" || busy === "scene") void api.image.cancel();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      wide
      title={t("ساخت تصویر کاور با Gemini", "Generate the cover with Gemini")}
      footer={
        <div className="row between gap-sm wrap cover-gen-foot">
          <span className="tiny muted" dir="auto">
            {t(`هر تصویر حدود ${usd(price)} (${size}) از حساب گوگلِ کلید`, `About ${usd(price)} per image (${size}), billed to the key's Google account`)}
          </span>
          <span className="row gap-sm">
            {busy === "image" || busy === "scene" ? (
              <Button variant="ghost" onClick={() => void api.image.cancel()}>
                {t("لغو", "Cancel")}
              </Button>
            ) : null}
            {selected ? (
              <Button onClick={() => void apply()} disabled={busy !== null || !plan?.hasAudio} variant="primary">
                {busy === "apply" ? <span className="spinner tts-spin" aria-hidden="true" /> : null}{" "}
                {plan?.hasCover ? t("جایگزین کاور فعلی", "Replace the current cover") : t("استفاده به‌عنوان کاور", "Use as cover")}
              </Button>
            ) : null}
            <Button variant={selected ? "ghost" : "primary"} onClick={() => void generate()} disabled={busy !== null || !plan || !hasKeys || !scene.trim()}>
              {busy === "image" ? <span className="spinner tts-spin" aria-hidden="true" /> : <GeminiIcon size={14} />}{" "}
              {candidates.length > 0 ? t("ساخت یکی دیگر", "Generate another") : t("ساخت تصویر", "Generate image")}
            </Button>
          </span>
        </div>
      }
    >
      <div className="tts-dialog cover-gen">
        {!hasKeys ? (
          <Callout tone="warn" title={t("کلید API برای تصویر لازم است", "An image API key is needed")}>
            <AddKeysForm kind="image" compact onStatus={setKeys} />
            <p className="tiny muted">
              {t(
                "مدل‌های تصویر Gemini سطح رایگان ندارند؛ پروژهٔ گوگلِ کلید باید پرداخت (billing) فعال داشته باشد. کلیدهای بیشتر در «تنظیمات»، بخش ساخت تصویر کاور.",
                "Gemini image models have no free tier: the key's Google project needs billing enabled. More keys in Settings → Gemini cover images.",
              )}
            </p>
          </Callout>
        ) : null}
        {planError ? <Callout tone="bad">{planError}</Callout> : null}
        {!plan && !planError ? <Spinner /> : null}

        {plan ? (
          <>
            <div className="row gap-sm wrap cover-gen-cast">
              <span className="tiny muted">{t("دو گوینده", "The two speakers")}</span>
              {plan.cast.map((member) => (
                <Badge key={member.name} tone="info">
                  <bdi>{member.name}</bdi> · {member.gender === "man" ? t("مرد", "man") : t("زن", "woman")}
                </Badge>
              ))}
              {plan.hasCover ? <Badge tone="muted">{t("کاور فعلی تا تأیید شما عوض نمی‌شود", "The current cover stays until you confirm")}</Badge> : null}
            </div>

            <Field
              label={t("صحنه (Scene)", "Scene")}
              hint={t(
                "به انگلیسی: دو گوینده چه می‌کنند و حالت چهره‌شان. مکان را فقط وقتی بنویسید که در گفت‌وگو مشخص است؛ کسانی که فقط درباره‌شان حرف زده می‌شود نباید در تصویر باشند.",
                "In English: what the two speakers do and how they look. Name a place only when the dialogue establishes it; people who are only talked about must not appear.",
              )}
              wide
            >
              <TextArea value={scene} onChange={setScene} rows={5} dir="ltr" />
              <div className="row gap-sm wrap cover-gen-scene-actions">
                <Button size="sm" onClick={() => void writeScene()} disabled={busy !== null || !canWriteScene}>
                  {busy === "scene" ? <span className="spinner tts-spin" aria-hidden="true" /> : <GeminiIcon size={13} />}{" "}
                  {t("نوشتن صحنه از روی گفت‌وگو", "Write the scene from the dialogue")}
                </Button>
                <span className="tiny muted" dir="ltr">
                  {SCENE_TEXT_MODEL} · {t("رایگان", "free")}
                </span>
                {!plan.sceneSaved ? <span className="tiny muted">{t("متن فعلی یک صحنهٔ خنثای پیش‌فرض است.", "The current text is a neutral default.")}</span> : null}
              </div>
            </Field>

            <details
              className="cover-gen-prompt"
              onToggle={(event) => {
                if (!(event.currentTarget as HTMLDetailsElement).open) return;
                if (!editPrompt) setPrompt(autoPrompt);
              }}
            >
              <summary>{t("متن کامل درخواست (سبک ثابت + صحنه + گویندگان)", "Full prompt (fixed style + scene + speakers)")}</summary>
              {editPrompt ? (
                <>
                  <TextArea value={prompt} onChange={setPrompt} rows={10} dir="ltr" mono />
                  <Button size="sm" variant="ghost" onClick={() => setEditPrompt(false)}>
                    {t("بازگشت به متن خودکار", "Back to the automatic prompt")}
                  </Button>
                </>
              ) : (
                <>
                  <pre className="cover-gen-prompt-text" dir="ltr">
                    {autoPrompt}
                  </pre>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPrompt(autoPrompt);
                      setEditPrompt(true);
                    }}
                  >
                    {t("ویرایش دستی متن کامل", "Edit the full prompt by hand")}
                  </Button>
                </>
              )}
            </details>

            <details className="cover-gen-model">
              <summary>
                {t("مدل و وضوح", "Model and resolution")}:{" "}
                <bdi dir="ltr">
                  {IMAGE_MODELS.find((entry) => entry.id === model)?.label} · {size} · {usd(price)}
                </bdi>
              </summary>
              <ModelPicker status={status} onStatus={setStatus} disabled={busy !== null} />
            </details>

            {busy === "image" || busy === "scene" ? (
              <div className="tts-progress cover-gen-progress">
                <span className="spinner tts-spin" aria-hidden="true" /> <span>{progressText(progress, t)}</span>
              </div>
            ) : null}
            {error ? <Callout tone="bad">{error}</Callout> : null}

            {selected ? (
              <div className="cover-gen-result" ref={resultRef}>
                <div className="row gap-sm wrap cover-gen-saved">
                  <span className="tiny">
                    {t("ذخیره شد در پوشهٔ پکیج:", "Saved in the package folder:")}{" "}
                    <bdi dir="ltr" className="mono">
                      {GENERATED_COVERS}/{selected.fileName}
                    </bdi>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => void api.app.showItemInFolder(selected.filePath).catch(() => undefined)}>
                    {t("نمایش در پوشه", "Show in folder")}
                  </Button>
                </div>
                <img src={selected.url} alt="generated cover" className="cover-gen-image" />
                <div className="row gap-sm wrap tiny muted">
                  <bdi dir="ltr">
                    {selected.width}×{selected.height} · JPEG · {formatBytes(selected.bytes)} · {selected.model} {selected.size} · ≈{usd(selected.priceUsd)}
                  </bdi>
                  {selected.sourceWidth !== selected.width || selected.sourceHeight !== selected.height ? (
                    <span>
                      {t("برش از", "cut from")}{" "}
                      <bdi dir="ltr">
                        {selected.sourceWidth}×{selected.sourceHeight}
                      </bdi>
                    </span>
                  ) : null}
                  {selected.keySwitches > 0 ? <span>{t(`${selected.keySwitches} بار جابه‌جایی کلید`, `${selected.keySwitches} key switch(es)`)}</span> : null}
                </div>
                {!plan.hasAudio ? (
                  <Callout tone="warn">
                    {t(
                      "کاور بعد از ساخت یا انتخاب صدای گفت‌وگو ثبت می‌شود. تصویر در پوشهٔ پکیج می‌ماند و بعداً هم می‌توانید آن را به‌عنوان کاور انتخاب کنید.",
                      "The cover can be attached once the dialogue audio exists. The image stays in the package folder, so you can pick it as the cover later.",
                    )}
                  </Callout>
                ) : null}
              </div>
            ) : null}

            {candidates.length > 1 ? (
              <div className="cover-gen-strip" role="listbox" aria-label={t("تصویرهای ساخته‌شده", "Generated images")}>
                {candidates.map((candidate) => (
                  <button
                    key={candidate.token}
                    type="button"
                    role="option"
                    aria-selected={candidate.token === chosen}
                    className={`cover-gen-thumb${candidate.token === chosen ? " is-chosen" : ""}`}
                    onClick={() => setChosen(candidate.token)}
                  >
                    <img src={candidate.url} alt="" />
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
