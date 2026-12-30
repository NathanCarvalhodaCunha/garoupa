"use client";

import Link from "next/link";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { formatAmount, parseMoney, type Cents } from "@/domain/money";
import { NOTE_LABEL, NOTES, type Note } from "@/domain/types";
import { OUTDATED, reload } from "../attempt";
import { CheckIcon } from "../icons";
import { cx, tone } from "./basics";

type Look = "primary" | "quiet" | "plain" | "danger";

const LOOK: Record<Look, string> = {
  primary: "bg-button text-on-button hover:bg-button-hover",
  quiet: "border border-line-strong text-ink hover:bg-well",
  plain: "text-ink-2 hover:bg-[color-mix(in_oklab,var(--ink)_8%,transparent)] hover:text-ink",
  danger: "bg-danger text-surface hover:opacity-90",
};

export const buttonClass = (look: Look = "primary", size: "sm" | "md" = "md", className?: string) =>
  cx(
    "inline-flex items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap transition-[background-color,opacity,scale] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55",
    size === "sm" ? "tap min-h-9 px-3 text-sm" : "min-h-11 px-4 md:pointer-fine:min-h-10",
    LOOK[look],
    className,
  );

export function Button({ look, size, className, pending, children, ...props }: ComponentProps<"button"> & { look?: Look; size?: "sm" | "md"; pending?: boolean }) {
  return (
    <button type="button" {...props} disabled={props.disabled || pending} aria-busy={pending || undefined} className={buttonClass(look, size, className)}>
      {children}
    </button>
  );
}

export const ButtonLink = ({ look, size, className, ...props }: ComponentProps<typeof Link> & { look?: Look; size?: "sm" | "md" }) => (
  <Link {...props} className={buttonClass(look, size, className)} />
);

export function IconButton({ label, className, children, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button" aria-label={label} title={label} {...props}
      className={cx("grid size-11 shrink-0 place-items-center rounded-control text-ink-2 transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--ink)_8%,transparent)] hover:text-ink disabled:opacity-40 md:pointer-fine:size-9", className)}
    >
      {children}
    </button>
  );
}

/** Rótulo, campo, dica e erro, já ligados para leitores de tela. */
export function Field({ label, hint, error, children, className }: {
  label: string; hint?: ReactNode; error?: string | null; className?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      {children({ id, ...(note ? { "aria-describedby": `${id}-nota` } : {}), ...(error ? { "aria-invalid": true as const } : {}) })}
      {note && <p id={`${id}-nota`} role={error ? "alert" : undefined} className={cx("mt-1 text-xs", error ? "font-semibold text-danger" : "text-ink-2")}>{note}</p>}
    </div>
  );
}

export const Input = ({ className, ...props }: ComponentProps<"input">) => <input autoComplete="off" {...props} className={cx("field", className)} />;
export const Select = ({ className, ...props }: ComponentProps<"select">) => <select {...props} className={cx("field", className)} />;

/** Aceita "82,5", "1.234,56" ou "R$ 90" e arruma ao sair do campo. */
export function MoneyInput({ value, onChange, signed, className, ...props }: Omit<ComponentProps<"input">, "value" | "onChange"> & {
  value: Cents | null; onChange: (value: Cents | null) => void;
  /** Aceita negativo. O teclado numérico dos celulares não tem o sinal de menos. */
  signed?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="relative block">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-ink-2">R$</span>
      <input
        {...props}
        inputMode={signed ? "text" : "decimal"} autoComplete="off" placeholder="0,00"
        className={cx("field pl-10! fig", className)}
        value={draft ?? (value === null ? "" : formatAmount(value))}
        onChange={(event) => {
          setDraft(event.target.value);
          onChange(parseMoney(event.target.value));
        }}
        onBlur={(event) => {
          setDraft(null);
          props.onBlur?.(event);
        }}
      />
    </span>
  );
}

/** Escolha única entre poucas opções, como botões lado a lado. */
export function Segmented<T extends string>({ label, value, options, onChange, className, mark }: {
  label: string; value: T; options: ReadonlyArray<{ value: T; label: string }>; onChange: (value: T) => void; className?: string;
  /** Nome que o tutorial usa para pôr esta escolha em destaque. */
  mark?: string;
}) {
  const name = useId();
  return (
    <fieldset data-tutorial={mark} className={cx("flex rounded-control bg-well p-1", className)}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={cx(
            "flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-[6px] px-3 text-center text-sm font-semibold transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-accent md:pointer-fine:min-h-8",
            option.value === value ? "bg-field text-ink shadow-[0_1px_2px_var(--line)]" : "text-ink-2 hover:text-ink",
          )}
        >
          <input type="radio" name={name} className="sr-only" checked={option.value === value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (checked: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span
        aria-hidden
        className={cx(
          "relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
          "after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-field after:transition-transform after:duration-150",
          checked ? "bg-button after:translate-x-4" : "bg-line-strong",
        )}
      />
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-ink-2">{hint}</span>}
      </span>
    </label>
  );
}

/** Cores com o nome do animal da cédula, para ninguém depender só de enxergar a cor. */
export function NotePicker({ value, onChange, label = "Cor", notes = NOTES }: { value: Note; onChange: (note: Note) => void; label?: string; notes?: readonly Note[] }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold">{label}: <span className="font-normal text-ink-2">{NOTE_LABEL[value].animal.toLowerCase()}</span></legend>
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {notes.map((note) => (
          <label key={note} title={NOTE_LABEL[note].animal} style={tone(note)} className="relative grid size-9 cursor-pointer place-items-center rounded-control bg-(--tone) text-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
            <input type="radio" name={name} className="sr-only" checked={note === value} onChange={() => onChange(note)} aria-label={NOTE_LABEL[note].animal} />
            {note === value && <CheckIcon size={18} weight="bold" aria-hidden />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** O erro e, quando só recarregar resolve, o botão que recarrega. */
export const ErrorText = ({ children }: { children: ReactNode }) => (
  <>{children}{children === OUTDATED && <> <button type="button" className="link tap text-current" onClick={reload}>Recarregar a página</button></>}</>
);

export const FormError = ({ children }: { children?: ReactNode }) =>
  children ? <p role="alert" className="rounded-control bg-[color-mix(in_oklab,var(--c-onca)_16%,var(--surface))] px-3 py-2 text-sm font-semibold text-danger"><ErrorText>{children}</ErrorText></p> : null;
