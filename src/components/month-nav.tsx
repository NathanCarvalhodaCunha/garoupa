import Link from "next/link";
import { monthName, monthOf, shiftMonth, type MonthKey } from "@/domain/dates";
import { capitalize } from "@/domain/text";
import { CaretLeftIcon, CaretRightIcon } from "./icons";

/** Nome do mês com setas. Cada mês tem seu endereço, então o "voltar" do navegador funciona. */
export function MonthNav({ month, today, path, params = {}, heading }: {
  month: MonthKey; today: string; path: string; params?: Record<string, string | undefined>;
  /** O mês é o título da página. */
  heading?: boolean;
}) {
  const link = (target: MonthKey) => {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
    if (target !== monthOf(today)) query.set("mes", target);
    return query.size ? `${path}?${query}` : path;
  };
  const arrow = "grid size-11 place-items-center rounded-control text-ink-2 hover:bg-[color-mix(in_oklab,var(--ink)_8%,transparent)] hover:text-ink md:pointer-fine:size-9";
  const name = capitalize(monthName(month, today));
  return (
    <div data-tutorial="meses" className="flex flex-wrap items-center gap-1">
      {heading ? <h1 className="mr-1 text-2xl">{name}</h1> : <p className="mr-1 text-lg font-semibold">{name}</p>}
      <Link href={link(shiftMonth(month, -1))} aria-label={`Ver ${monthName(shiftMonth(month, -1), today)}`} className={arrow} scroll={false}><CaretLeftIcon size={20} /></Link>
      <Link href={link(shiftMonth(month, 1))} aria-label={`Ver ${monthName(shiftMonth(month, 1), today)}`} className={arrow} scroll={false}><CaretRightIcon size={20} /></Link>
      {month !== monthOf(today) && <Link href={link(monthOf(today))} className="link tap ml-2 text-sm">Voltar para este mês</Link>}
    </div>
  );
}
