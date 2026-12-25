import { formatMoney, type Cents } from "@/domain/money";
import type { Note } from "@/domain/types";
import { cx, tone } from "../ui/basics";
import { NOTE_HEIGHT, NOTE_WIDTH } from "./engraving";
import { Mark } from "./logo";

/**
 * Como cada parte é impressa: o que já foi gasto perde a tinta, o que vai vencer
 * fica claro, o guardado troca de cor e o que está livre sai inteiro.
 */
export type Ink = "gone" | "due" | "saved" | "free";

const INK: Record<Ink, { line: string; opacity: number; paper: string }> = {
  gone: { line: "var(--ink-3)", opacity: 0.2, paper: "color-mix(in oklab, var(--ink) 5%, var(--surface))" },
  due: { line: "var(--tone)", opacity: 0.45, paper: "color-mix(in oklab, var(--tone) 9%, var(--surface))" },
  saved: { line: "var(--c-mico)", opacity: 1, paper: "color-mix(in oklab, var(--c-mico) 20%, var(--surface))" },
  free: { line: "var(--tone)", opacity: 1, paper: "color-mix(in oklab, var(--tone) 24%, var(--surface))" },
};

export interface NotePart {
  ink: Ink;
  /** Fração da nota, de 0 a 1. */
  share: number;
}

/** Uma cédula impressa em partes. O texto vai por cima, à esquerda. */
export function Banknote({ parts, note, thread, children, className, label, medal = true, still, live }: {
  parts: NotePart[]; note: Note; thread?: number; children?: React.ReactNode; className?: string; label: string; medal?: boolean; still?: boolean;
  /** As partes mudam enquanto a pessoa olha: em vez de trocar, elas deslizam. */
  live?: boolean;
}) {
  const layers = parts
    .map((part, i) => {
      const from = parts.slice(0, i).reduce((total, p) => total + p.share, 0);
      return { ...part, from, to: Math.min(1, from + part.share) };
    })
    .filter((part) => live || part.to - part.from > 0.001);

  return (
    <div className={cx("@container relative isolate overflow-hidden rounded-note shadow-[0_1px_0_var(--line),0_14px_30px_-18px_rgb(3_12_18/0.5)]", className)} style={tone(note)}>
      <div role="img" aria-label={label} className={cx("absolute inset-0 -z-10", !still && "animate-[print_900ms_var(--ease-out)]")}>
        {layers.map((layer) => {
          const ink = INK[layer.ink];
          return (
            <div key={layer.ink} className={cx("absolute inset-0", live && "transition-[clip-path] duration-500 ease-out")} style={{ clipPath: `inset(0 ${(100 - layer.to * 100).toFixed(3)}% 0 ${(layer.from * 100).toFixed(3)}%)`, background: ink.paper }}>
              <div className="absolute inset-0 mask-[linear-gradient(to_bottom,rgb(0_0_0/0.28)_44%,#000_78%)] @lg:mask-[linear-gradient(to_right,rgb(0_0_0/0.3)_46%,#000_66%)]" style={{ color: ink.line, opacity: ink.opacity }}>
                <svg viewBox={`0 0 ${NOTE_WIDTH} ${NOTE_HEIGHT}`} preserveAspectRatio="xMaxYMid slice" className="absolute inset-0 size-full">
                  <use href="#g-note" />
                </svg>
                {medal && (
                  // A roseta fica a 556 de 720 do desenho; o peixe acompanha o mesmo ponto.
                  <svg viewBox={`0 0 ${NOTE_WIDTH} ${NOTE_HEIGHT}`} preserveAspectRatio="xMaxYMid slice" className="absolute inset-0 size-full">
                    <foreignObject x="506" y="118" width="100" height="64"><Mark className="size-full" /></foreignObject>
                  </svg>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {thread !== undefined && (
        // Clara atrás do texto, para não cobrir o valor, e forte na base, onde fica o rótulo do dia.
        <div aria-hidden className="absolute inset-y-0 -z-10 w-1.5 -translate-x-1/2 bg-[repeating-linear-gradient(to_bottom,var(--ink)_0_14px,transparent_14px_20px)] mask-[linear-gradient(to_bottom,rgb(0_0_0/0.16)_70%,rgb(0_0_0/0.85)_86%)]" style={{ left: `${thread * 100}%` }} />
      )}
      {children}
    </div>
  );
}

/** O valor em destaque numa cédula. `className` define o tamanho (--size) e a margem lateral somada (--inset). */
export function NoteAmount({ value, className }: { value: Cents; className: string }) {
  const text = formatMoney(value);
  return <p className={cx("fig-xl fig-fit leading-none", className)} style={{ "--chars": text.length } as React.CSSProperties}>{text}</p>;
}
