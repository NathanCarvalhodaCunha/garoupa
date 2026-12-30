import Link from "next/link";
import { dayOf, firstDay, lastDay, monthName, monthOf, type IsoDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { monthParts, type Outlook } from "@/domain/outlook";
import type { Note } from "@/domain/types";
import { Rosette, Swatch, type Ink } from "../brand/rosette";
import { BigMoney, Money, tone } from "../ui/basics";
import { AddIncome } from "./add-income";

/** O mês num círculo: a parte sem tinta já foi gasta, e a parte inteira ainda está livre. */
export function MonthSummary({ outlook, note, today, demo }: {
  outlook: Omit<Outlook, "expense" | "investing" | "projected" | "projectedFree">; note: Note; today: IsoDate;
  /** Na página inicial, sem os caminhos que pedem login. */
  demo?: boolean;
}) {
  const { base, spent, upcoming, saved, free, month, perDay, pace, daysLeft, elapsed, baseSource } = outlook;
  const name = monthName(month, today);
  const current = month === monthOf(today);
  const past = month < monthOf(today);
  const parts = monthParts(outlook);
  const { over, known } = parts;
  const items: Array<{ ink: Ink; label: string; value: number; href?: string }> = [
    { ink: "gone", label: "Gasto", value: spent, href: `/transacoes?tipo=gastos${current ? "" : `&mes=${month}`}` },
    { ink: "due", label: "A pagar", value: upcoming, href: `/transacoes?tipo=gastos&situacao=pendentes${current ? "" : `&mes=${month}`}` },
    { ink: "saved", label: "Guardado", value: saved, href: "/metas" },
    ...(known ? [{ ink: "free" as const, label: over ? "Falta" : "Livre", value: Math.abs(free) }] : []),
  ];

  return (
    <section data-tutorial="circulo" aria-label={`Resumo de ${name}`} style={tone(over ? "onca" : note)} className="@container rounded-panel bg-surface p-4 sm:p-6">
      <div className="grid grid-cols-[42%_minmax(0,1fr)] items-center gap-x-4 gap-y-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-8">
        <div className="@container col-span-2 self-end sm:col-span-1">
          {known ? (
            <>
              <h2 className="text-lg">{over ? `Passou do que tinha para ${name}` : current ? `Livre até ${dayOf(lastDay(month))} de ${name}` : `Livre em ${name}`}</h2>
              <BigMoney value={free} className="mt-1.5 [--size:3.4rem]" />
              <p className="mt-3 max-w-[38ch] text-ink-2">
                {over ? `${saved > 0 ? "Os gastos, as contas e o que você guardou" : "Os gastos e as contas do mês"} somam mais do que ${baseSource === "limit" ? "o teto que você definiu" : "o que entra"}.`
                  : current ? <>Dá <Money value={perDay} whole className="text-ink" /> por dia{daysLeft > 1 ? ` nos ${daysLeft} dias que faltam` : " hoje"}.{pace > 0 && <> Seu dia a dia tem custado <Money value={pace} whole className="text-ink" />.</>}</>
                  : <>De <Money value={base} whole className="text-ink" /> {baseSource === "limit" ? "de teto" : past ? "que entraram" : "que entram"}.</>}
              </p>
            </>
          ) : (
            <>
              <h2 className="text-2xl">Falta anotar o que {past ? "entrou" : "entra"} em {name}</h2>
              <p className="mt-2 mb-4 max-w-[38ch] text-ink-2">Com o salário ou outra receita anotada, o círculo ganha cor e mostra quanto {past ? "sobrou" : "ainda está livre"}.</p>
              <AddIncome date={current ? undefined : firstDay(month)} />
            </>
          )}
        </div>
        <Rosette
          today={current && known && !over ? elapsed : undefined} className="w-full sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mx-5 sm:my-4 sm:w-[min(37cqw,16rem)]"
          label={`Círculo de ${name}: ${items.map((i) => `${i.label.toLowerCase()} ${formatMoney(i.value)}`).join(", ")}`}
          parts={[{ ink: "gone", share: parts.spent }, { ink: "due", share: parts.upcoming }, { ink: "saved", share: parts.saved }, { ink: "free", share: parts.free }]}
        />
        <dl data-tutorial="partes" className="space-y-2.5 self-center sm:self-start">
          {items.map((item) => (
            <div key={item.label} className="relative flex justify-between gap-x-4 max-sm:flex-col">
              <dt className="flex items-center gap-2.5 text-ink-2 max-sm:text-sm">
                <Swatch ink={item.ink} />
                {item.href && !demo ? <Link href={item.href} className="after:absolute after:inset-x-0 after:-inset-y-1.25 hover:underline">{item.label}</Link> : item.label}
              </dt>
              <dd className="max-sm:pl-5.5"><Money value={item.value} /></dd>
            </div>
          ))}
        </dl>
      </div>
      {known && (
        <p className="mt-5 border-t border-line pt-3 text-sm text-ink-2">
          {baseSource === "limit" ? <>Teto do mês: <Money value={base} />. </> : <>Entradas do mês: <Money value={outlook.income.total} />{outlook.income.pending > 0 && <>, sendo <Money value={outlook.income.pending} /> ainda por receber</>}. </>}
          {current && !over && <>O risco no círculo marca hoje. Se a parte sem cor passar dele, você está gastando mais rápido que o mês.</>}
        </p>
      )}
    </section>
  );
}
