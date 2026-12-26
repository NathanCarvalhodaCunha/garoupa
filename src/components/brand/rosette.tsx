import type { ReactNode } from "react";
import type { Note } from "@/domain/types";
import { cx, tone } from "../ui/basics";
import { Mark } from "./logo";

/**
 * A tinta conta o que houve com o dinheiro: o que foi gasto perde a cor, o que vai vencer
 * fica claro, o guardado fica dourado e o que está livre sai inteiro.
 */
export type Ink = "gone" | "due" | "saved" | "free";

const INK: Record<Ink, string> = {
  gone: "color-mix(in srgb, var(--ink-3) 28%, transparent)",
  due: "color-mix(in srgb, var(--tone) 48%, transparent)",
  saved: "var(--c-mico)",
  free: "var(--tone)",
};

export interface Part {
  ink: Ink;
  /** Fração do círculo, de 0 a 1. */
  share: number;
}

/** O círculo inteiro. Ao abrir a página, a tinta dá a volta uma vez. */
export const WHOLE: Part[] = [{ ink: "free", share: 1 }, { ink: "gone", share: 0 }];

/**
 * O círculo da garoupa, gravado como numa cédula. As partes dão a volta a partir do topo, no sentido do relógio.
 * É só nele que o saldo aparece desenhado: quando um valor muda, a tinta desliza e o resto da tela fica igual.
 */
export function Rosette({ parts, note, today, fine, label, className, children }: {
  parts: Part[]; className?: string;
  /** Fica no centro, no lugar da garoupa. */
  children?: ReactNode;
  /** Sem ela, vale a cor (--tone) de quem está em volta. */
  note?: Note;
  /** Fração do mês que já passou: vira um risco com o rótulo "hoje". */
  today?: number;
  /** Para um círculo grande. A página precisa de <Engraving fine />. */
  fine?: boolean;
  /** Descreve o desenho. Sem descrição, ele é só enfeite para os leitores de tela. */
  label?: string;
}) {
  const cuts = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).reduce((turn, part) => turn + part.share, 0));
  const inks = parts.map(({ ink }, i) => `${INK[ink]} 0${i < cuts.length ? ` var(--cut-${i + 1})` : ""}`);
  const angle = (today ?? 0) * 2 * Math.PI;
  return (
    <div role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className={cx("relative aspect-square", className)} style={note && tone(note)}>
      <div
        className={cx("rosette absolute inset-0", fine && "rosette-fine")}
        style={{ background: `conic-gradient(${inks.join(", ")})`, ...Object.fromEntries(cuts.map((cut, i) => [`--cut-${i + 1}`, `${(cut * 100).toFixed(2)}%`])) }}
      />
      {children ?? <Mark className="absolute top-1/2 left-1/2 w-[37%] -translate-1/2 text-(--tone)" />}
      {today !== undefined && (
        <>
          <span className="absolute inset-0" style={{ rotate: `${today}turn` }}>
            <span className="absolute -top-[3%] left-1/2 h-[31%] w-[3px] -translate-x-1/2 rounded-full bg-ink outline-2 outline-surface" />
          </span>
          <span
            className="absolute -translate-1/2 text-xs font-semibold text-ink-2 max-sm:hidden"
            style={{ left: `calc(50% + ${Math.sin(angle).toFixed(3)} * (50% + 1.5rem))`, top: `calc(50% - ${Math.cos(angle).toFixed(3)} * (50% + 1rem))` }}
          >
            hoje
          </span>
        </>
      )}
    </div>
  );
}

/** A cor de cada parte, ao lado do nome dela. */
export const Swatch = ({ ink, className }: { ink: Ink; className?: string }) => (
  <span aria-hidden className={cx("size-3 shrink-0 rounded-full", ink === "gone" && "ring-1 ring-line-strong ring-inset", className)} style={{ background: INK[ink] }} />
);
