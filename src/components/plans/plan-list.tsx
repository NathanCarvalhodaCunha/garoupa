"use client";

import { useState } from "react";
import { formatDayMonth, monthName, monthOf, shortDay } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import type { InstallmentPlan } from "@/server/services/transactions";
import type { Names } from "../entry/entry-list";
import { openWindow } from "../entry/store";
import { CaretDownIcon, CheckIcon } from "../icons";
import { Amount, CategoryBadge, cx, Meter, tone } from "../ui/basics";
import { Button } from "../ui/controls";

/** Uma casa por parcela: dá para contar quantas faltam sem ler número. */
function Steps({ count, done, color }: { count: number; done: number; color: Parameters<typeof tone>[0] }) {
  if (count > 24) return <Meter value={done / count} note={color} label="Parcelas que já passaram" />;
  return (
    <div role="img" aria-label={`${done} de ${count} parcelas`} style={tone(color)} className="flex h-2.5 gap-0.5">
      {Array.from({ length: count }, (_, i) => <span key={i} className={cx("flex-1 last:rounded-r-[4px]", i < done ? "bg-(--tone)" : "bg-[color-mix(in_oklab,var(--tone)_20%,var(--surface))]")} />)}
    </div>
  );
}

export function PlanList({ plans, names, today }: { plans: InstallmentPlan[]; names: Names; today: string }) {
  return <ul className="divide-y divide-line">{plans.map((plan) => <PlanRow key={plan.groupId} plan={plan} names={names} today={today} />)}</ul>;
}

function PlanRow({ plan, names, today }: { plan: InstallmentPlan; names: Names; today: string }) {
  const [open, setOpen] = useState(false);
  const category = plan.categoryId ? names.categories[plan.categoryId] : null;
  const next = plan.items.find((i) => !i.done);
  const last = plan.items.at(-1)!;
  const missing = plan.items.length - plan.paidCount;
  return (
    <li className="py-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 rounded-control text-left">
        <CategoryBadge category={category} />
        <span className="min-w-0 flex-1">
          <span className="name-row">
            <span className="name font-semibold">{plan.description}</span>
            <span className="fig col">{next ? formatMoney(plan.left) : formatMoney(plan.total)}</span>
          </span>
          <span className="mt-1.5 mb-1 block"><Steps count={plan.items.length} done={plan.paidCount} color={category?.color ?? "garoupa"} /></span>
          <span className="flex flex-wrap justify-between gap-x-3 text-sm text-ink-2">
            <span>{next ? <>{missing === 1 ? "falta 1 parcela" : `faltam ${missing} parcelas`} de <Amount value={next.amount} /></> : `${plan.items.length} parcelas, terminou em ${formatDayMonth(last.date)}`}</span>
            {next && <span>acaba em {monthName(monthOf(last.date), today)}</span>}
          </span>
        </span>
        <CaretDownIcon size={16} aria-hidden className={cx("shrink-0 text-ink-2 transition-transform duration-150", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-3 md:pl-12">
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {plan.items.map((item) => (
              <li key={item.id} className={cx("flex items-center gap-2 border-t border-line py-1.5 text-sm", item.done && "text-ink-2")}>
                <span className="col w-12">{item.number}/{plan.count}</span>
                <span className="flex-1">{shortDay(item.date, today)}</span>
                {item.done && <CheckIcon size={14} weight="bold" className="text-good" aria-label="já passou" />}
                <span className="fig col">{formatMoney(item.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-2">
            <span>Total <Amount value={plan.total} />, {names.wallets[plan.walletId]}.</span>
            {next && (
              <Button
                look="quiet" size="sm"
                onClick={() => openWindow({
                  type: "edit",
                  entry: {
                    key: next.id, transactionId: next.id, depositId: null, kind: "expense", description: plan.description, amount: next.amount, date: next.date, walletId: plan.walletId,
                    categoryId: plan.categoryId, method: plan.method, status: "pending", recurringId: null, occurrenceDate: null, onCard: plan.method === "credit", invoiceMonth: next.invoiceMonth, notes: null,
                    installment: { groupId: plan.groupId, number: next.number, count: plan.count },
                  },
                })}
              >
                Editar próxima parcela
              </Button>
            )}
          </p>
        </div>
      )}
    </li>
  );
}
