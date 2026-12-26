"use client";

import { useState } from "react";
import { formatMoney, sum } from "@/domain/money";
import { monthParts } from "@/domain/outlook";
import { Rosette, Swatch, type Ink } from "../brand/rosette";
import { CheckIcon, PlusIcon } from "../icons";
import { BigMoney, cx, Money } from "../ui/basics";

const INCOME = 480_000;
const DAYS_LEFT = 20;
const ITEMS: Array<{ name: string; state: string; amount: number; ink: Exclude<Ink, "free"> }> = [
  { name: "Mercado", state: "já gasto", amount: 62_000, ink: "gone" },
  { name: "Jantar fora", state: "já gasto", amount: 18_000, ink: "gone" },
  { name: "Aluguel", state: "a pagar", amount: 145_000, ink: "due" },
  { name: "Fatura", state: "a pagar", amount: 89_000, ink: "due" },
  { name: "Internet", state: "a pagar", amount: 11_000, ink: "due" },
  { name: "Reserva", state: "guardado", amount: 50_000, ink: "saved" },
];

/** O círculo do mês para mexer: cada conta posta ou tirada muda a tinta que ainda resta. São dois quadros da grade do começo da página. */
export function MonthDemo() {
  const [on, setOn] = useState(["Mercado", "Aluguel", "Reserva"]);
  const total = (ink: Ink) => sum(ITEMS.filter((item) => item.ink === ink && on.includes(item.name)).map((item) => item.amount));
  const [spent, upcoming, saved] = [total("gone"), total("due"), total("saved")];
  const free = INCOME - spent - upcoming - saved;
  const parts = monthParts({ base: INCOME, spent, upcoming, saved, free });
  const toggle = (name: string) => setOn((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));

  return (
    <>
      <div className="flex flex-col items-center gap-x-10 gap-y-6 text-center sm:max-lg:flex-row sm:max-lg:text-left lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:justify-center">
        <Rosette
          fine className="w-64 shrink-0 sm:w-72 lg:w-[min(100%,58dvh)]"
          label={`Círculo do mês de exemplo: gasto ${formatMoney(spent)}, a pagar ${formatMoney(upcoming)}, guardado ${formatMoney(saved)}, livre ${formatMoney(free)}`}
          parts={[{ ink: "gone", share: parts.spent }, { ink: "due", share: parts.upcoming }, { ink: "saved", share: parts.saved }, { ink: "free", share: parts.free }]}
        />
        <div aria-live="polite" className="@container w-full min-w-0 sm:max-lg:flex-1">
          <BigMoney value={free} className="[--size:clamp(2.6rem,1.8rem+2.4vw,3.5rem)]" />
          <p className="mt-2 text-ink-2">livres até o fim do mês, ou <Money value={Math.floor(free / DAYS_LEFT)} whole className="text-ink" /> por dia</p>
        </div>
      </div>
      <div className="lg:self-start">
        <p id="contas-do-mes" className="mb-3 font-semibold">O salário é de {formatMoney(INCOME, { whole: true })}. Ponha ou tire uma conta:</p>
        <div role="group" aria-labelledby="contas-do-mes" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ITEMS.map((item) => {
            const active = on.includes(item.name);
            return (
              <button
                key={item.name} type="button" aria-pressed={active} onClick={() => toggle(item.name)}
                className={cx("flex min-h-16 items-center gap-2.5 rounded-control border px-3 py-2 text-left transition-[background-color,border-color,scale] duration-150 active:scale-[0.98]", active ? "border-transparent bg-well" : "border-line-strong hover:bg-well")}
              >
                <Swatch ink={item.ink} className={active ? undefined : "opacity-50"} />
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
    </>
  );
}
