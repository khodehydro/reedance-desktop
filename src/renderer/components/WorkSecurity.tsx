import React, { useCallback, useEffect, useState } from "react";
import { FingerprintPattern as Fingerprint, IdCard, KeyRound, ShieldCheck, ShieldOff, ShieldQuestionMark, ShieldX, UserPlus } from "lucide-react";
import { formatFingerprint, type WorkIdentityInfo, type WorkImportConfirm, type WorkOperatorRecord, type WorkSecurity, type WorkVerdict } from "@shared/work";
import { IS_OPERATOR } from "@shared/edition";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatDate } from "../format";
import { Badge, Button, Callout, CopyButton, Mono, Section, Toggle, useToast } from "./ui";

/**
 * Work-package security UI (1.0.57): who signed a package, the operator's
 * own key in Settings, the studio's list of operator keys, and the choice of
 * the operator a studio package goes to.
 */

function cleanError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

/** `7F3A-91C2-…` in monospace, with the whole fingerprint as tooltip. */
export function FingerprintText({ value }: { value: string }): React.ReactElement {
  return <Mono title={value}>{formatFingerprint(value)}</Mono>;
}

const VERDICT_TONE: Record<WorkVerdict, "ok" | "info" | "warn" | "bad"> = {
  studio: "ok",
  self: "info",
  trusted: "ok",
  new: "warn",
  blocked: "bad",
  legacy: "bad",
};

export function VerdictBadge({ verdict }: { verdict: WorkVerdict }): React.ReactElement {
  const { t } = useLang();
  const label: Record<WorkVerdict, string> = {
    studio: t("امضای Reedance Studio", "Signed by Reedance Studio"),
    self: t("بستهٔ خود شما", "Your own package"),
    trusted: t("اپراتور مورد اعتماد", "Trusted operator"),
    new: t("اپراتور ناشناس", "Unknown operator"),
    blocked: t("اپراتور مسدود", "Blocked operator"),
    legacy: t("قالب قدیمی بدون امضا", "Old format, unsigned"),
  };
  const Icon = verdict === "new" ? ShieldQuestionMark : verdict === "blocked" ? ShieldOff : verdict === "legacy" ? ShieldX : ShieldCheck;
  return (
    <Badge tone={VERDICT_TONE[verdict]}>
      <Icon size={12} aria-hidden="true" /> {label[verdict]}
    </Badge>
  );
}

/** The import dialog's security block; `confirm` collects what the user accepted. */
export function WorkSecurityPanel({
  security,
  operatorName,
  confirm,
  onConfirm,
}: {
  security: WorkSecurity;
  operatorName: string;
  confirm: WorkImportConfirm;
  onConfirm: (next: WorkImportConfirm) => void;
}): React.ReactElement {
  const { t } = useLang();
  const { verdict, signer } = security;
  return (
    <div className="stack gap-sm">
      <div className="row gap wrap">
        <VerdictBadge verdict={verdict} />
        {signer ? (
          <span className="row gap-sm">
            <Fingerprint size={14} aria-hidden="true" />
            <FingerprintText value={signer.fingerprint} />
          </span>
        ) : null}
        {security.container === 2 ? (
          <Badge tone="muted">
            <KeyRound size={12} aria-hidden="true" /> {t(`رمز پساکوانتومی · ${security.readers} گیرنده`, `Post-quantum sealed · ${security.readers} readers`)}
          </Badge>
        ) : null}
      </div>

      {verdict === "new" ? (
        <Callout tone="warn" title={t("این اپراتور را هنوز نمی‌شناسید", "You do not know this operator yet")}>
          <div className="stack gap-sm">
            <span>
              {t(
                `بسته با کلید تازه‌ای امضا شده که نامش را «${operatorName}» گذاشته. از خود اپراتور (تلفنی یا حضوری، نه از همان راهی که فایل آمده) بخواهید اثر انگشت را از «تنظیمات ← هویت بستهٔ کار» برایتان بخواند و با این مقایسه کنید:`,
                `The package is signed by a new key that calls itself "${operatorName}". Ask the operator (by phone or in person, not over the channel the file came through) to read the fingerprint from Settings → Work-package identity and compare it with:`,
              )}
            </span>
            {signer ? (
              <strong>
                <FingerprintText value={signer.fingerprint} />
              </strong>
            ) : null}
            <Toggle
              checked={confirm.trustNew === true}
              onChange={(value) => onConfirm({ ...confirm, trustNew: value })}
              label={t("مقایسه کردم و یکی است؛ به این اپراتور اعتماد دارم", "I compared it and it matches; I trust this operator")}
              hint={t("بسته‌های بعدی همین کلید بدون این سؤال باز می‌شوند.", "Later packages from this key open without asking.")}
            />
          </div>
        </Callout>
      ) : null}

      {verdict === "blocked" ? (
        <Callout tone="bad" title={t("این اپراتور مسدود است", "This operator is blocked")}>
          {t(
            "بسته وارد نمی‌شود. اگر اشتباه است، در «تنظیمات ← اپراتورها» رفع انسداد کنید.",
            "The package cannot be imported. If that is a mistake, unblock the key in Settings → Operators.",
          )}
        </Callout>
      ) : null}

      {verdict === "legacy" ? (
        <Callout tone="bad" title={t("بستهٔ قدیمی (1.0.55) بدون امضا", "Old (1.0.55) package without a signature")}>
          <div className="stack gap-sm">
            <span>
              {t(
                "این قالب با کلیدی مشترک بین همهٔ برنامه‌ها رمز شده بود؛ معلوم نیست واقعاً چه کسی آن را ساخته. فقط اگر مطمئنید از کجا آمده واردش کنید و از اپراتور بخواهید برنامه‌اش را به‌روز کند.",
                "This format used one key shared by every app, so there is no proof of who made it. Import it only if you are sure where it came from, and ask the operator to update their app.",
              )}
            </span>
            <Toggle
              checked={confirm.acceptLegacy === true}
              onChange={(value) => onConfirm({ ...confirm, acceptLegacy: value })}
              label={t("می‌دانم بسته امضا ندارد؛ واردش کن", "I know it is unsigned; import it")}
            />
          </div>
        </Callout>
      ) : null}

      {security.knownAs ? (
        <Callout tone="info" title={t("نام تازه برای کلیدی آشنا", "A known key with a new name")}>
          {t(
            `این کلید در فهرست شما «${security.knownAs}» است و حالا «${operatorName}» نوشته.`,
            `This key is "${security.knownAs}" in your list and now says "${operatorName}".`,
          )}
        </Callout>
      ) : null}

      {security.nameClash ? (
        <Callout tone="bad" title={t("نام تکراری با کلید دیگر", "Same name, different key")}>
          <span>
            {t(
              `اپراتور مورد اعتماد دیگری با همین نام «${security.nameClash.name}» و کلید دیگری دارید. ممکن است کسی خودش را جای او جا زده باشد؛ اثر انگشت را حتماً بپرسید.`,
              `Another trusted operator already uses the name "${security.nameClash.name}" with a different key. Someone may be posing as them; check the fingerprint.`,
            )}{" "}
            <FingerprintText value={security.nameClash.fingerprint} />
          </span>
        </Callout>
      ) : null}

      {security.duplicate ? (
        <Callout tone="warn" title={t("این بسته قبلاً وارد شده", "This package was imported before")}>
          {t(
            `همین بسته (همان شناسه) ${formatDate(security.duplicate.importedAt)} وارد شده است. ورود دوباره، تغییرات بعدی پروژه را با محتوای بسته جایگزین می‌کند.`,
            `This exact package (same id) was imported on ${formatDate(security.duplicate.importedAt)}. Importing it again replaces later changes in the project with the package's content.`,
          )}
        </Callout>
      ) : null}
    </div>
  );
}

/** What the import button needs before it is enabled. */
export function securityReady(security: WorkSecurity, confirm: WorkImportConfirm): boolean {
  if (security.verdict === "blocked") return false;
  if (security.confirm.includes("trust-new") && !confirm.trustNew) return false;
  if (security.confirm.includes("legacy") && !confirm.acceptLegacy) return false;
  return true;
}

/** Studio export: which trusted operator(s) can open the package. */
export function RecipientPicker({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }): React.ReactElement {
  const { t } = useLang();
  const [operators, setOperators] = useState<WorkOperatorRecord[] | null>(null);
  useEffect(() => {
    void api.work.operators().then((list) => setOperators(list.filter((item) => item.status === "trusted")));
  }, []);
  if (!operators) return <p className="muted">…</p>;
  if (operators.length === 0) {
    return (
      <Callout tone="warn" title={t("هنوز اپراتوری ندارید", "No operator yet")}>
        {t(
          "بستهٔ استودیو فقط برای اپراتورهای شناخته‌شده رمز می‌شود. یک بسته از اپراتور وارد کنید یا کارت هویتش (.rdid) را در «تنظیمات ← اپراتورها» اضافه کنید.",
          "A studio package is sealed only to known operators. Import a package from the operator, or add their identity card (.rdid) in Settings → Operators.",
        )}
      </Callout>
    );
  }
  return (
    <div className="stack gap-sm">
      <span className="muted">{t("گیرنده (فقط همین‌ها و خود استودیو بسته را باز می‌کنند):", "Readers (only these and the studio can open it):")}</span>
      {operators.map((item) => (
        <Toggle
          key={item.fingerprint}
          checked={selected.includes(item.fingerprint)}
          onChange={(value) =>
            onChange(value ? [...selected, item.fingerprint].slice(0, 6) : selected.filter((fingerprint) => fingerprint !== item.fingerprint))
          }
          label={item.name}
          hint={formatFingerprint(item.fingerprint)}
        />
      ))}
    </div>
  );
}

/** Settings: the operator's own key (operator app) or the operator list (studio). */
export function WorkIdentitySection(): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [identity, setIdentity] = useState<WorkIdentityInfo | null>(null);
  const [operators, setOperators] = useState<WorkOperatorRecord[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(async () => {
    try {
      if (IS_OPERATOR) setIdentity(await api.work.identity());
      else setOperators(await api.work.operators());
    } catch (error) {
      toast.push(cleanError(error), "bad");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      toast.push(cleanError(error), "bad");
    }
  };

  return (
    <>
      {IS_OPERATOR ? (
        <Section
          icon={Fingerprint}
          title={t("هویت بستهٔ کار", "Work-package identity")}
          description={t(
            "هر بستهٔ کار با کلید خصوصی همین برنامه امضا و فقط برای Reedance Studio (و خود شما) رمز می‌شود. کلید با حساب ویندوز شما محافظت می‌شود و از این کامپیوتر بیرون نمی‌رود. اثر انگشت زیر را مدیر برای شناختن شما می‌پرسد.",
            "Every work package is signed with this app's private key and sealed for Reedance Studio (and you) only. The key is protected by your Windows account and never leaves this computer. The owner asks for the fingerprint below to recognise you.",
          )}
        >
          {identity ? (
            <div className="stack gap-sm">
              <div className="row gap wrap">
                <span>{t("اثر انگشت", "Fingerprint")}:</span>
                <strong>
                  <FingerprintText value={identity.fingerprint} />
                </strong>
                <CopyButton value={formatFingerprint(identity.fingerprint)} label={t("کپی", "Copy")} />
              </div>
              {identity.createdAt ? (
                <span className="muted">
                  {t("ساخته‌شده", "Created")} {formatDate(identity.createdAt)}
                </span>
              ) : null}
              {!identity.protected ? (
                <Callout tone="warn">
                  {t(
                    "انبار امن سیستم در دسترس نبود؛ کلید بدون رمز ذخیره شده است. روی ویندوز معمولی این پیام نباید دیده شود.",
                    "The system key store was not available, so the key is stored unencrypted. On a normal Windows install this should not appear.",
                  )}
                </Callout>
              ) : null}
              {IS_OPERATOR ? (
                <div className="row gap wrap">
                  <Button
                    size="sm"
                    icon={IdCard}
                    onClick={() =>
                      void run(async () => {
                        const saved = await api.work.saveIdentityCard();
                        if (saved) toast.push(t("کارت هویت ذخیره شد؛ آن را برای مدیر بفرستید.", "Identity card saved; send it to the owner."), "ok");
                      })
                    }
                  >
                    {t("ذخیرهٔ کارت هویت (.rdid)…", "Save identity card (.rdid)…")}
                  </Button>
                  {confirmReset ? (
                    <>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          void run(async () => {
                            setIdentity(await api.work.resetIdentity());
                            setConfirmReset(false);
                            toast.push(
                              t("هویت تازه ساخته شد؛ اثر انگشت جدید را به مدیر بدهید.", "New identity made; give the new fingerprint to the owner."),
                              "warn",
                            );
                          })
                        }
                      >
                        {t("بله، کلید تازه بساز", "Yes, make a new key")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                        {t("انصراف", "Cancel")}
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmReset(true)}>
                      {t("ساخت هویت تازه…", "New identity…")}
                    </Button>
                  )}
                </div>
              ) : null}
              {IS_OPERATOR && confirmReset ? (
                <Callout tone="warn">
                  {t(
                    "فقط اگر کلید لو رفته یا کامپیوتر عوض شده. مدیر بستهٔ بعدی شما را «ناشناس» می‌بیند و باید اثر انگشت تازه را تأیید کند؛ بسته‌هایی که استودیو برای کلید قبلی فرستاده دیگر باز نمی‌شوند.",
                    "Only if the key leaked or the computer changed. The owner will see your next package as unknown and must confirm the new fingerprint; packages the studio sealed for the old key will no longer open.",
                  )}
                </Callout>
              ) : null}
            </div>
          ) : (
            <p className="muted">…</p>
          )}
        </Section>
      ) : null}

      {IS_OPERATOR ? null : (
        <Section
          icon={UserPlus}
          title={t("اپراتورها", "Operators")}
          description={t(
            "کلیدهایی که می‌شناسید. اپراتور با اولین بسته‌ای که بعد از مقایسهٔ اثر انگشت وارد می‌کنید یا با کارت هویتش اضافه می‌شود. بستهٔ اپراتور مسدود وارد نمی‌شود و بستهٔ استودیو فقط برای اپراتور مورد اعتماد رمز می‌شود.",
            "The keys you know. An operator is added by the first package you import after comparing the fingerprint, or by their identity card. A blocked operator's packages are refused; studio packages are sealed only to trusted operators.",
          )}
          actions={
            <Button
              size="sm"
              icon={IdCard}
              onClick={() =>
                void run(async () => {
                  const added = await api.work.addOperatorCard();
                  if (added) {
                    toast.push(t(`«${added.name}» اضافه شد.`, `"${added.name}" added.`), "ok");
                    setOperators(await api.work.operators());
                  }
                })
              }
            >
              {t("افزودن از کارت هویت…", "Add from identity card…")}
            </Button>
          }
        >
          {operators.length === 0 ? (
            <p className="muted">{t("هنوز هیچ اپراتوری ندارید.", "No operators yet.")}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t("نام", "Name")}</th>
                  <th>{t("اثر انگشت", "Fingerprint")}</th>
                  <th>{t("بسته‌ها", "Packages")}</th>
                  <th>{t("آخرین بار", "Last seen")}</th>
                  <th>{t("وضعیت", "Status")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {operators.map((item) => (
                  <tr key={item.fingerprint}>
                    <td dir="auto">{item.name}</td>
                    <td>
                      <FingerprintText value={item.fingerprint} />
                    </td>
                    <td>{item.packages}</td>
                    <td>{item.lastSeen ? formatDate(item.lastSeen) : "—"}</td>
                    <td>
                      <Badge tone={item.status === "trusted" ? "ok" : "bad"}>
                        {item.status === "trusted" ? t("مورد اعتماد", "Trusted") : t("مسدود", "Blocked")}
                      </Badge>
                    </td>
                    <td>
                      <div className="row gap-sm">
                        <Button
                          size="sm"
                          variant={item.status === "trusted" ? "ghost" : "default"}
                          onClick={() =>
                            void run(async () =>
                              setOperators(await api.work.setOperatorStatus(item.fingerprint, item.status === "trusted" ? "blocked" : "trusted")),
                            )
                          }
                        >
                          {item.status === "trusted" ? t("مسدود کن", "Block") : t("رفع انسداد", "Unblock")}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void run(async () => setOperators(await api.work.removeOperator(item.fingerprint)))}>
                          {t("حذف", "Remove")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      )}
    </>
  );
}
