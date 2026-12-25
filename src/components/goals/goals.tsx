"use client";

import { useState } from "react";
import { toast } from "sonner";
import { formatDate, monthName, monthOf, shortDay } from "@/domain/dates";
import { formatMoney, formatPercent } from "@/domain/money";
import { deleteGoal, deleteGoalEntry } from "@/server/actions/finance";
import type { GoalView } from "@/server/services/goals";
import { Banknote, NoteAmount } from "../brand/note";
import { ListBulletsIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "../icons";
import { Amount, cx, WithAmounts } from "../ui/basics";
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
    <article aria-label={goal.name}>
      <Banknote
        note={goal.color} className="h-40 sm:h-44" label={`${formatPercent(progress, 0)} da nota de ${goal.name} já está impressa`}
        parts={[{ ink: "free", share: progress }, { ink: "gone", share: 1 - progress }]}
      >
        <div className="flex h-full flex-col p-5">
          <h2 className="name max-w-[85%] shrink-0 text-lg [-webkit-line-clamp:2]">{goal.name}</h2>
          <NoteAmount value={saved} className="mt-auto pt-1.5 [--inset:2.5rem] [--size:var(--text-3xl)]" />
          <p className="mt-1.5">de <Amount value={target} />, {formatPercent(progress, 0)}</p>
        </div>
      </Banknote>
      <p className={cx("mt-3 max-w-[60ch]", done && "font-semibold")}><WithAmounts text={advice(goal, today)} /></p>
      {linked && <p className="mt-1 text-sm text-ink-2">Acompanha o investimento {goal.investmentName}.</p>}
      <div className="mt-3 flex items-center gap-2">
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
