"use client";

import { useState } from "react";
import { formatMoney, sum } from "@/domain/money";
import { noteParts } from "@/domain/outlook";
import { Banknote, NoteAmount, type Ink } from "../brand/note";
import { CheckIcon, PlusIcon } from "../icons";
import { cx, Money, tone } from "../ui/basics";

const INCOME = 480_000;
const DAYS_LEFT = 20;
const ITEMS: Array<{ name: string; state: string; amount: number; ink: Exclude<Ink, "free"> }> = [
  { name: "Mercado", state: "já gasto", amount: 62_000, ink: "gone" },
  { name: "Jantar fora", state: "já gasto", amount: 18_000, ink: "gone" },
  { name: "Aluguel", state: "a pagar", amount: 145_000, ink: "due" },
  { name: "Fatura", state: "a pagar", amount: 89_000, ink: "due" },
  { name: "Reserva", state: "guardado", amount: 50_000, ink: "saved" },
];
const SWATCH = {
  gone: "bg-[color-mix(in_oklab,var(--ink)_9%,var(--surface))] ring-1 ring-inset ring-line-strong",
  due: "bg-[color-mix(in_oklab,var(--tone)_38%,var(--surface))]",
  saved: "bg-(--c-mico)",
};

/** A nota do mês para mexer: cada conta posta ou tirada muda o que ainda está impresso. */
export function NoteDemo() {
  const [on, setOn] = useState(["Mercado", "Aluguel", "Reserva"]);
  const total = (ink: Ink) => sum(ITEMS.filter((item) => item.ink === ink && on.includes(item.name)).map((item) => item.amount));
  const [spent, upcoming, saved] = [total("gone"), total("due"), total("saved")];
  const free = INCOME - spent - upcoming - saved;
  const parts = noteParts({ base: INCOME, spent, upcoming, saved, free });
  const toggle = (name: string) => setOn((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));

  return (
    <div>
      <Banknote
        live note="garoupa" className="h-64 sm:h-72 lg:h-80"
        label={`Nota do mês de exemplo: gasto ${formatMoney(spent)}, a pagar ${formatMoney(upcoming)}, guardado ${formatMoney(saved)}, livre ${formatMoney(free)}`}
        parts={[{ ink: "gone", share: parts.spent }, { ink: "due", share: parts.upcoming }, { ink: "saved", share: parts.saved }, { ink: "free", share: parts.free }]}
      >
        <div className="flex h-full flex-col p-5 sm:p-8" aria-live="polite">
          <p className="text-lg font-semibold">Livre até o fim do mês</p>
          <NoteAmount value={free} className="mt-1 [--inset:2.5rem] [--size:clamp(2.6rem,1.4rem+5.4vw,5.25rem)] sm:[--inset:4rem]" />
          <p className="mt-4 max-w-[24ch] sm:max-w-[34ch]">De um salário de {formatMoney(INCOME, { whole: true })}. Dá <Money value={Math.floor(free / DAYS_LEFT)} whole /> por dia nos {DAYS_LEFT} dias que faltam.</p>
        </div>
      </Banknote>
      <div role="group" aria-label="Ponha ou tire contas do mês" style={tone("garoupa")} className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {ITEMS.map((item) => {
          const active = on.includes(item.name);
          return (
            <button
              key={item.name} type="button" aria-pressed={active} onClick={() => toggle(item.name)}
              className={cx("flex min-h-16 items-center gap-3 rounded-control border px-3 py-2 text-left transition-[background-color,border-color,scale] duration-150 active:scale-[0.98]", active ? "border-transparent bg-surface" : "border-line-strong hover:bg-well")}
            >
              <span aria-hidden className={cx("h-8 w-2 shrink-0 rounded-[2px]", SWATCH[item.ink], !active && "opacity-35")} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block font-semibold">{item.name}</span>
                <span className="text-sm text-ink-2"><Money value={item.amount} whole className="text-ink" /> <span className="max-sm:block">{item.state}</span></span>
              </span>
              <span aria-hidden className="shrink-0 text-ink-2">{active ? <CheckIcon size={18} weight="bold" /> : <PlusIcon size={18} />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
