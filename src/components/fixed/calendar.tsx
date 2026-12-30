"use client";

import { useState } from "react";
import { dateIn, dayOf, daysInMonth, relativeDay, weekdayOf, type MonthKey } from "@/domain/dates";
import { groupBy } from "@/domain/group";
import { formatMoney, sum } from "@/domain/money";
import { capitalize, plural } from "@/domain/text";
import type { FixedKind, Note } from "@/domain/types";
import { CheckIcon } from "../icons";
import { cx, tone } from "../ui/basics";

export interface CalendarItem {
  key: string;
  date: string;
  description: string;
  amount: number;
  kind: FixedKind;
  done: boolean;
  note: Note;
}

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const DONE: Record<FixedKind, string> = { income: "recebido", expense: "pago", investment: "aplicado" };

/** Folhinha do mês: em que dia o dinheiro sai e entra. */
export function FixedCalendar({ month, today, items }: { month: MonthKey; today: string; items: CalendarItem[] }) {
  const byDate = groupBy(items, (i) => i.date);
  const first = [...byDate.keys()].sort().find((date) => date >= today) ?? [...byDate.keys()].sort()[0] ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked && byDate.has(picked) ? picked : first;
  const list = selected ? byDate.get(selected)! : [];

  return (
    <div>
      <div className="grid grid-cols-7">
        {WEEK.map((name) => <div key={name} className="pb-1.5 text-center text-sm text-ink-2 md:text-left md:pl-1.5">{name}</div>)}
        {Array.from({ length: weekdayOf(dateIn(month, 1)) }, (_, i) => <div key={i} className="border-t border-line" />)}
        {Array.from({ length: daysInMonth(month) }, (_, i) => {
          const date = dateIn(month, i + 1);
          const day = byDate.get(date);
          const number = <span className={cx("grid size-6.5 place-items-center rounded-full text-sm", date === today && "bg-ink font-bold text-page", !day && date !== today && "text-ink-2")}>{dayOf(date)}</span>;
          if (!day) return <div key={date} className="flex min-h-13 flex-col items-center border-t border-line pt-1 md:min-h-21 md:items-start md:pl-0.5">{number}</div>;
          return (
            <button
              key={date} type="button" aria-pressed={date === selected} onClick={() => setPicked(date)}
              aria-label={`${relativeDay(date, today)}: ${plural(day.length, "vencimento", "vencimentos")}`}
              className={cx("flex min-h-13 min-w-0 flex-col items-center gap-1 border-t pt-1 pb-1 text-left transition-colors md:min-h-21 md:items-stretch md:px-0.5", date === selected ? "border-accent bg-well" : "border-line hover:bg-well")}
            >
              {number}
              <span className="flex gap-0.5 md:hidden">{day.slice(0, 4).map((item) => <span key={item.key} style={tone(item.note)} className={cx("size-1.5 rounded-full bg-(--tone)", item.done && "opacity-40")} />)}</span>
              <span className="hidden min-w-0 flex-col gap-0.5 md:flex">
                {day.slice(0, day.length > 3 ? 2 : 3).map((item) => (
                  <span key={item.key} style={tone(item.note)} className={cx("truncate border-l-3 pl-1 text-xs leading-4.5", item.done ? "border-line-strong text-ink-2" : "border-(--tone) font-semibold")}>{item.description}</span>
                ))}
                {day.length > 3 && <span className="pl-1 text-xs text-ink-2">e mais {day.length - 2}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 border-t border-line-strong pt-3" aria-live="polite">
        {selected ? (
          <>
            <p className="flex justify-between gap-4 font-semibold"><span>{capitalize(relativeDay(selected, today))}</span>{list.length > 1 && <span className="fig col">{formatMoney(sum(list.map((i) => (i.kind === "income" ? i.amount : -i.amount))), { sign: true })}</span>}</p>
            <ul className="mt-1">
              {list.map((item) => (
                <li key={item.key} className="flex items-center gap-2.5 py-1.5">
                  <span aria-hidden style={tone(item.note)} className="size-2.5 rounded-[3px] bg-(--tone)" />
                  <span className="name min-w-0 flex-1">{item.description}</span>
                  {item.done && <span className="flex items-center gap-1 text-sm text-good"><CheckIcon size={14} weight="bold" aria-hidden />{DONE[item.kind]}</span>}
                  <span className={cx("fig col", item.kind === "income" && "text-accent")}>{item.kind === "income" ? "+" : ""}{formatMoney(item.amount)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="text-ink-2">Nada fixo neste mês.</p>}
      </div>
    </div>
  );
}
