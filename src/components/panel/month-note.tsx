import Link from "next/link";
import { dayOf, lastDay, monthName, monthOf, type IsoDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { noteParts, type Outlook } from "@/domain/outlook";
import type { Note } from "@/domain/types";
import { Banknote, NoteAmount, type Ink } from "../brand/note";
import { cx, Money, tone } from "../ui/basics";

const SWATCH: Record<Ink, string> = {
  gone: "bg-[color-mix(in_oklab,var(--ink)_9%,var(--surface))] ring-1 ring-inset ring-line-strong",
  due: "bg-[color-mix(in_oklab,var(--tone)_38%,var(--surface))]",
  saved: "bg-(--c-mico)",
  free: "bg-(--tone)",
};

/** A nota do mês: quanto dela já perdeu a tinta, quanto ainda está inteiro. */
export function MonthNote({ outlook, note, today }: { outlook: Outlook; note: Note; today: IsoDate }) {
  const { base, spent, upcoming, saved, free, month, perDay, pace, daysLeft, elapsed, baseSource } = outlook;
  const name = monthName(month, today);
  const current = month === monthOf(today);
  const parts = noteParts(outlook);
  const over = free < 0;
  const empty = base <= 0 && spent + upcoming === 0;
  const items: Array<{ ink: Ink; label: string; value: number; href?: string }> = [
    { ink: "gone", label: "Gasto", value: spent, href: `/transacoes?tipo=gastos${current ? "" : `&mes=${month}`}` },
    { ink: "due", label: "A pagar", value: upcoming, href: `/transacoes?tipo=gastos&situacao=pendentes${current ? "" : `&mes=${month}`}` },
    { ink: "saved", label: "Guardado", value: saved, href: "/metas" },
    { ink: "free", label: over ? "Falta" : "Livre", value: Math.abs(free) },
  ];

  return (
    <section aria-label={`Resumo de ${name}`}>
      <Banknote
        note={over ? "onca" : note} thread={current ? elapsed : undefined} className="h-52 sm:h-64"
        label={`Nota de ${name}: ${items.map((i) => `${i.label.toLowerCase()} ${formatMoney(i.value)}`).join(", ")}`}
        parts={[{ ink: "gone", share: parts.spent }, { ink: "due", share: parts.upcoming }, { ink: "saved", share: parts.saved }, { ink: "free", share: parts.free }]}
      >
        <div className="flex h-full flex-col p-5 sm:p-7">
          <p className="font-semibold">{over ? `Passou do que tinha para ${name}` : current ? `Livre até ${dayOf(lastDay(month))} de ${name}` : `Livre em ${name}`}</p>
          <NoteAmount value={free} className="mt-1 [--inset:2.5rem] [--size:clamp(2.1rem,1.2rem+4.6vw,3.6rem)] sm:[--inset:3.5rem]" />
          <p className="mt-3 max-w-[30ch] text-[0.95rem] sm:max-w-[36ch]">
            {empty ? "Anote o que entra no mês, como o salário, para a nota começar a valer." : over ? `Os gastos e as contas do mês somam mais do que ${baseSource === "limit" ? "o teto que você definiu" : "o que entra"}.` : current ? <>Dá <Money value={perDay} whole /> por dia{daysLeft > 1 ? ` nos ${daysLeft} dias que faltam` : " hoje"}.{pace > 0 && <> Seu dia a dia tem custado <Money value={pace} whole />.</>}</> : <>De <Money value={base} whole /> {baseSource === "limit" ? "de teto" : "que entram"}.</>}
          </p>
        </div>
      </Banknote>
      {current && (
        <p aria-hidden className="relative h-6 text-xs font-semibold text-ink-2">
          <span className="absolute top-1.5" style={{ left: `${elapsed * 100}%`, transform: `translateX(${elapsed > 0.9 ? -100 : elapsed < 0.1 ? 0 : -50}%)` }}>hoje</span>
        </p>
      )}
      <dl className={cx("grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4", !current && "mt-4")} style={tone(over ? "onca" : note)}>
        {items.map((item) => (
          <div key={item.label}>
            <dt className="flex items-center gap-2 text-sm text-ink-2">
              <span aria-hidden className={cx("h-2.5 w-4 rounded-[2px]", SWATCH[item.ink])} />
              {item.href ? <Link href={item.href} className="hover:underline">{item.label}</Link> : item.label}
            </dt>
            <dd className="mt-0.5 text-lg"><Money value={item.value} /></dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-ink-2">
        {baseSource === "limit" ? <>Teto do mês: <Money value={base} />. </> : <>Entradas do mês: <Money value={outlook.income.total} />{outlook.income.pending > 0 && <>, sendo <Money value={outlook.income.pending} /> ainda por receber</>}. </>}
        {current && !empty && !over && <>A faixa tracejada é hoje. Se o papel sem tinta passar dela, você está gastando mais rápido que o mês.</>}
      </p>
    </section>
  );
}
