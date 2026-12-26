"use client";

import { useState } from "react";
import { toast } from "sonner";
import { formatDate, monthName, monthOf, shortDay } from "@/domain/dates";
import { formatMoney, formatPercent } from "@/domain/money";
import { deleteGoal, deleteGoalEntry } from "@/server/actions/finance";
import type { GoalView } from "@/server/services/goals";
import { Rosette } from "../brand/rosette";
import { ListBulletsIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "../icons";
import { Amount, BigMoney, cx, WithAmounts } from "../ui/basics";
import { Button, ButtonLink, IconButton } from "../ui/controls";
import { Confirm, Dialog, Menu } from "../ui/overlays";
import { useRun } from "../use-save";
import { GoalEntryForm, GoalForm, type GoalDraft } from "./goal-form";

type Investments = Array<{ id: string; name: string }>;

export function NewGoal({ investments, today, draft, label = "Nova meta", look }: { investments: Investments; today: string; draft?: GoalDraft; label?: string; look?: "primary" | "quiet" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} onClick={() => setOpen(true)}><PlusIcon size={17} weight="bold" aria-hidden />{label}</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Nova meta"><GoalForm draft={draft} investments={investments} today={today} onDone={() => setOpen(false)} /></Dialog>
    </>
  );
}

/** Uma frase só: o que fazer agora para chegar lá. */
function advice({ plan, deadline }: GoalView, today: string): string {
  const { done, saved, target, remaining, perMonth, pace, expectedMonth, late } = plan;
  if (done) return saved > target ? `Meta cumprida, com ${formatMoney(saved - target)} de sobra.` : "Meta cumprida.";
  if (deadline && deadline < today) return `O prazo era ${formatDate(deadline)}. Ainda faltam ${formatMoney(remaining)}.`;
  const soon = expectedMonth && monthName(expectedMonth, today);
  if (deadline && perMonth !== null) {
    const plan = `Guarde ${formatMoney(perMonth)} por mês para chegar em ${monthName(monthOf(deadline), today)}.`;
    if (pace <= 0) return plan;
    return late && soon ? `${plan} No ritmo de até agora, ${formatMoney(pace)} por mês, só em ${soon}.` : `${plan} Você está no ritmo.`;
  }
  return soon ? `Faltam ${formatMoney(remaining)}. Guardando ${formatMoney(pace)} por mês, como até agora, fecha em ${soon}.` : `Faltam ${formatMoney(remaining)}.`;
}

export function GoalCard({ goal, investments, today }: { goal: GoalView; investments: Investments; today: string }) {
  const [open, setOpen] = useState<"put" | "take" | "edit" | "moves" | "remove" | null>(null);
  const { run, pending } = useRun();
  const close = () => setOpen(null);
  const { saved, target, progress, done } = goal.plan;
  const linked = goal.investmentId !== null;
  return (
    <article aria-label={goal.name} className="flex flex-col rounded-panel bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="@container min-w-0 flex-1">
          <h2 className="name text-lg [-webkit-line-clamp:2]">{goal.name}</h2>
          <BigMoney value={saved} className="mt-2 [--size:var(--text-3xl)]" />
          <p className="mt-1.5 text-ink-2">de <Amount value={target} />, {formatPercent(progress, 0)}</p>
        </div>
        <Rosette
          note={goal.color} className="w-24 shrink-0 min-[24rem]:w-28 lg:w-32" label={`${formatPercent(progress, 0)} da meta ${goal.name}`}
          parts={[{ ink: "free", share: progress }, { ink: "gone", share: 1 - progress }]}
        />
      </div>
      <p className={cx("mt-3 mb-4 max-w-[60ch]", done && "font-semibold")}><WithAmounts text={advice(goal, today)} /></p>
      {linked && <p className="-mt-3 mb-4 text-sm text-ink-2">Acompanha o investimento {goal.investmentName}.</p>}
      <div className="mt-auto flex items-center gap-2">
        {linked ? <ButtonLink look="quiet" size="sm" href="/investimentos">Ver investimento</ButtonLink> : (
          <>
            <Button size="sm" onClick={() => setOpen("put")}>Guardar</Button>
            {saved > 0 && <Button size="sm" look="quiet" onClick={() => setOpen("take")}>Retirar</Button>}
          </>
        )}
        <Menu
          label={`Opções de ${goal.name}`}
          items={[
            ...(linked ? [] : [{ label: "Ver movimentos", icon: ListBulletsIcon, onSelect: () => setOpen("moves") }]),
            { label: "Editar", icon: PencilSimpleIcon, onSelect: () => setOpen("edit") },
            "separator",
            { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => setOpen("remove") },
          ]}
        />
      </div>

      <Dialog open={open === "put" || open === "take"} onOpenChange={close} title={open === "take" ? `Retirar de ${goal.name}` : `Guardar em ${goal.name}`}>
        <GoalEntryForm goal={goal} taking={open === "take"} today={today} onDone={close} />
      </Dialog>
      <Dialog open={open === "edit"} onOpenChange={close} title="Editar meta"><GoalForm goal={goal} investments={investments} today={today} onDone={close} /></Dialog>
      <Dialog open={open === "moves"} onOpenChange={close} title={goal.name}>
        {goal.entries.length === 0 ? <p className="text-ink-2">Nada guardado ainda.</p> : (
          <ul className="divide-y divide-line">
            {goal.entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 py-1.5">
                <span className="flex-1">{entry.amount > 0 ? "Guardou" : "Retirou"}<span className="block text-sm text-ink-2">{shortDay(entry.date, today)}</span></span>
                <span className="fig col">{formatMoney(Math.abs(entry.amount))}</span>
                <IconButton label="Excluir movimento" disabled={pending} onClick={() => run(() => deleteGoalEntry({ id: entry.id }), () => toast("Movimento excluído"))}><TrashIcon size={18} /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
      <Confirm
        open={open === "remove"} onOpenChange={close} title={`Excluir ${goal.name}?`} action="Excluir meta" pending={pending}
        onConfirm={() => run(() => deleteGoal({ id: goal.id }), () => { close(); toast("Meta excluída"); })}
      >
        <p>{linked ? "O investimento continua onde está." : "O dinheiro continua nas suas contas; só a separação e os movimentos da meta somem."}</p>
      </Confirm>
    </article>
  );
}
