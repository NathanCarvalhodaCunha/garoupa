"use client";

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { formatCompact, formatMoney } from "@/domain/money";
import type { Note } from "@/domain/types";
import { cx } from "../ui/basics";

export type Ink = Note | "ink";
export const inkVar = (ink: Ink) => (ink === "ink" ? "var(--ink-2)" : `var(--c-${ink})`);

export function Legend({ items }: { items: Array<{ name: string; ink: Ink; dashed?: boolean; line?: boolean }> }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-2">
          <Swatch {...item} />
          {item.name}
        </li>
      ))}
    </ul>
  );
}

export const Swatch = ({ ink, line, dashed }: { ink: Ink; line?: boolean; dashed?: boolean }) =>
  line ? <span aria-hidden className={cx("w-4 border-t-2", dashed && "border-dashed")} style={{ borderColor: inkVar(ink) }} /> : <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: inkVar(ink) }} />;

/** Posição escolhida com o mouse, o dedo ou as setas do teclado. */
export function useCursor(count: number, mode: "point" | "band") {
  const [index, setIndex] = useState<number | null>(null);
  const from = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setIndex(mode === "point" ? Math.round(ratio * (count - 1)) : Math.min(count - 1, Math.floor(ratio * count)));
  };
  return {
    index,
    handlers: {
      tabIndex: 0,
      onPointerMove: from,
      onPointerDown: from,
      onPointerLeave: () => setIndex(null),
      onBlur: () => setIndex(null),
      onKeyDown: (event: KeyboardEvent) => {
        const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (event.key === "Escape") setIndex(null);
        if (!move) return;
        event.preventDefault();
        setIndex((now) => (now === null ? (move > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, now + move))));
      },
    },
  };
}

export function Tooltip({ at, title, rows }: { at: number; title: string; rows: Array<{ name: string; value: number | null; ink?: Ink; line?: boolean; dashed?: boolean }> }) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 w-max max-w-64 rounded-control bg-ink px-3 py-2 text-sm text-page shadow-[0_8px_24px_rgb(3_12_18/0.3)]"
      style={{ left: `${at * 100}%`, transform: `translateX(${-at * 100}%)` }}
    >
      <p className="mb-1 font-semibold">{title}</p>
      {rows.filter((row) => row.value !== null).map((row) => (
        <p key={row.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2">{row.ink && <Swatch ink={row.ink} line={row.line} dashed={row.dashed} />}{row.name}</span>
          <span className="fig">{formatMoney(row.value!)}</span>
        </p>
      ))}
    </div>
  );
}

/** Eixo, linhas de grade e área do desenho. As posições são em %, então nada precisa ser medido. */
export function Plot({ ticks, min, max, height, children, xLabels, handlers, label }: {
  ticks: number[]; min: number; max: number; height: number; children: ReactNode; label: string;
  xLabels: Array<{ at: number; text: string; strong?: boolean; hideOnSmall?: boolean }>;
  handlers: ReturnType<typeof useCursor>["handlers"];
}) {
  const y = (value: number) => ((max - value) / (max - min)) * 100;
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-3">
      <div aria-hidden className="relative text-xs text-ink-2" style={{ height }}>
        <span className="invisible col">{ticks.map((t) => formatCompact(t)).reduce((a, b) => (b.length > a.length ? b : a), "")}</span>
        {ticks.map((tick) => <span key={tick} className="money col absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>{formatCompact(tick)}</span>)}
      </div>
      <div {...handlers} role="group" aria-label={`${label}. Use as setas para ler os valores.`} className="relative touch-pan-y rounded-[2px]" style={{ height }}>
        {ticks.map((tick) => <div key={tick} aria-hidden className={cx("absolute inset-x-0 h-px", tick === 0 ? "bg-line-strong" : "bg-line")} style={{ top: `${y(tick)}%` }} />)}
        {children}
      </div>
      <span />
      <div aria-hidden className="relative mt-1.5 h-5 text-xs text-ink-2">
        {xLabels.map((x) => (
          <span key={x.at} className={cx("absolute whitespace-nowrap", x.strong && "font-semibold text-ink", x.hideOnSmall && "max-sm:hidden")} style={{ left: `${x.at * 100}%`, transform: `translateX(${x.at < 0.02 ? 0 : x.at > 0.98 ? -100 : -50}%)` }}>{x.text}</span>
        ))}
      </div>
    </div>
  );
}

/** Os mesmos números em tabela, para quem prefere ler ou não enxerga o gráfico. */
export function DataTable({ head, rows }: { head: string[]; rows: Array<[string, ...Array<number | null>]> }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="tap w-fit rounded-control py-1 text-ink-2 underline decoration-line-strong underline-offset-3">Ver em tabela</summary>
      <div className="mt-2 max-h-80 overflow-auto">
        <table className="w-full min-w-max">
          <thead>
            <tr className="border-b border-line-strong text-left">{head.map((h, i) => <th key={h} scope="col" className={cx("py-1.5 pr-4 font-semibold", i > 0 && "text-right last:pr-0")}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(([name, ...values]) => (
              <tr key={name} className="border-b border-line">
                <th scope="row" className="py-1.5 pr-4 text-left font-normal">{name}</th>
                {values.map((value, i) => <td key={i} className="fig col py-1.5 pr-4 text-right last:pr-0">{value === null ? "" : formatMoney(value)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
