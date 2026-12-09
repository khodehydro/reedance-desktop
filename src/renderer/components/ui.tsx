import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, CircleCheck, Inbox, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";

export type ButtonVariant = "primary" | "default" | "ghost" | "danger" | "subtle";

export function Button({
  children,
  onClick,
  variant = "default",
  size = "md",
  disabled,
  title,
  type = "button",
  full,
  icon: IconComponent,
}: {
  children?: React.ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  full?: boolean;
  /** Lucide icon drawn before the label. */
  icon?: LucideIcon;
}): React.ReactElement {
  return (
    <button
      type={type}
      className={`btn btn-${variant} btn-${size}${full ? " btn-full" : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {IconComponent ? <IconComponent size={size === "sm" ? 14 : 16} strokeWidth={2} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
  title,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "ok" | "warn" | "bad" | "info" | "muted";
  title?: string;
}): React.ReactElement {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  wide,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  wide?: boolean;
}): React.ReactElement {
  return (
    <label className={`field${wide ? " field-wide" : ""}${error ? " field-error" : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && !error ? <span className="field-hint">{hint}</span> : null}
      {error ? <span className="field-error-text">{error}</span> : null}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  dir,
  mono,
  disabled,
  onKeyDown,
  type = "text",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  dir?: "ltr" | "rtl" | "auto";
  mono?: boolean;
  disabled?: boolean;
  onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  type?: "text" | "number" | "password";
}): React.ReactElement {
  return (
    <input
      className={`input${mono ? " mono" : ""}`}
      value={value}
      dir={dir}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      type={type}
      spellCheck={false}
    />
  );
}

export function TextArea({
  value,
  onChange,
  rows = 3,
  dir,
  placeholder,
  mono,
}: {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  dir?: "ltr" | "rtl" | "auto";
  placeholder?: string;
  mono?: boolean;
}): React.ReactElement {
  return (
    <textarea
      className={`input textarea${mono ? " mono" : ""}`}
      value={value}
      dir={dir}
      rows={rows}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      spellCheck={false}
    />
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  disabled,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  disabled?: boolean;
}): React.ReactElement {
  return (
    <select
      className="input select"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}): React.ReactElement {
  return (
    <label className={`toggle${disabled ? " toggle-disabled" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      <span className="toggle-text">
        <span>{label}</span>
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  );
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; badge?: string | number; icon?: LucideIcon }[];
  active: T;
  onChange: (id: T) => void;
}): React.ReactElement {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={active === tab.id}
          className={`tab${active === tab.id ? " tab-active" : ""}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon ? <tab.icon size={15} strokeWidth={2} aria-hidden="true" /> : null}
          {tab.label}
          {tab.badge !== undefined ? <span className="tab-badge">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}): React.ReactElement | null {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`modal${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn modal-close" onClick={onClose} aria-label="close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Progress({ value, max, tone = "info" }: { value: number; max: number; tone?: "info" | "ok" | "warn" }): React.ReactElement {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <span className={`progress progress-${tone}`} title={`${value}/${max}`}>
      <span style={{ width: `${percent}%` }} />
    </span>
  );
}

export function Callout({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn" | "bad" | "ok";
  title?: string;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={`callout callout-${tone}`}>
      {title ? (
        <strong className="callout-title">
          <CalloutIcon tone={tone} />
          {title}
        </strong>
      ) : null}
      {children ? <div className="callout-body">{children}</div> : null}
    </div>
  );
}

function CalloutIcon({ tone }: { tone: "info" | "warn" | "bad" | "ok" }): React.ReactElement {
  const IconComponent = tone === "warn" ? TriangleAlert : tone === "bad" ? CircleAlert : tone === "ok" ? CircleCheck : Info;
  return <IconComponent size={15} strokeWidth={2} aria-hidden="true" />;
}

export function Empty({
  title,
  body,
  action,
  icon: IconComponent = Inbox,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
}): React.ReactElement {
  return (
    <div className="empty">
      <div className="empty-mark">
        <IconComponent size={26} strokeWidth={1.8} aria-hidden="true" />
      </div>
      <h3>{title}</h3>
      {body ? <p>{body}</p> : null}
      {action}
    </div>
  );
}

/** Admin-panel stat card: label + tinted icon square on top, big number below. */
export function StatCard({
  label,
  value,
  tone = "info",
  icon: IconComponent,
}: {
  label: string;
  value: number | string;
  tone?: "info" | "ok" | "muted" | "bad";
  icon: LucideIcon;
}): React.ReactElement {
  return (
    <div className={`stat-card stat-${tone}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className="stat-icon" aria-hidden="true">
          <IconComponent size={19} strokeWidth={2} />
        </span>
      </div>
      <span className="stat-value">{typeof value === "number" ? value.toLocaleString("en-US") : value}</span>
    </div>
  );
}

export function Spinner({ label }: { label?: string }): React.ReactElement {
  return (
    <div className="spinner-wrap">
      <span className="spinner" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  icon: IconComponent,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** Optional Lucide icon shown in a tinted square before the title. */
  icon?: LucideIcon;
}): React.ReactElement {
  return (
    <section className="panel">
      <header className="panel-head">
        <div className={IconComponent ? "panel-title-row" : undefined}>
          {IconComponent ? (
            <span className="panel-icon" aria-hidden="true">
              <IconComponent size={17} strokeWidth={2} />
            </span>
          ) : null}
          <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
          </div>
        </div>
        {actions ? <div className="panel-actions">{actions}</div> : null}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

export function KeyValue({ items }: { items: { label: string; value: React.ReactNode; mono?: boolean }[] }): React.ReactElement {
  return (
    <dl className="kv">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd className={item.mono ? "mono" : undefined}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children, title }: { children: React.ReactNode; title?: string }): React.ReactElement {
  return (
    <code className="mono-inline" title={title}>
      {children}
    </code>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }, [value]);
  return (
    <Button variant="ghost" size="sm" onClick={() => void copy()}>
      {copied ? <Check size={14} aria-label="copied" /> : label}
    </Button>
  );
}

/* ------------------------------ toasts ------------------------------ */

export interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "ok" | "warn" | "bad";
}

interface ToastContextValue {
  push: (message: string, tone?: ToastItem["tone"]) => void;
}

const ToastContext = createContext<ToastContextValue>({ push: () => undefined });

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, tone: ToastItem["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, message, tone }]);
    setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 6000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts">
        {items.map((item) => (
          <div key={item.id} className={`toast toast-${item.tone}`}>
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
