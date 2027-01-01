"use client";

import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { formatMoney } from "@/domain/money";
import { describeSchedule } from "@/domain/recurrence";
import type { Repeat } from "@/domain/repeats";
import { deleteRecurring, pauseRecurring } from "@/server/actions/finance";
import type { RecurringView } from "@/server/services/recurring";
import type { Book } from "../entry/book";
import type { Names } from "../entry/entry-list";
import { PauseIcon, PencilSimpleIcon, PlayIcon, PlusIcon, TrashIcon, XIcon } from "../icons";
import { Amount, CategoryBadge, cx, InvestmentBadge } from "../ui/basics";
import { Button, IconButton } from "../ui/controls";
import { Confirm, Dialog, Menu } from "../ui/overlays";
import { useRun } from "../use-save";
import { RecurringForm, type Investments, type RecurringDraft } from "./recurring-form";

export function NewRule({ book, investments, draft, label = "Novo fixo", look }: { book: Book; investments: Investments; draft?: RecurringDraft; label?: string; look?: "primary" | "quiet" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} size={look ? "sm" : "md"} onClick={() => setOpen(true)}><PlusIcon size={17} weight="bold" aria-hidden />{label}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={draft?.kind === "income" ? "Nova receita fixa" : "Novo fixo"}><RecurringForm book={book} investments={investments} rule={draft} onDone={() => setOpen(false)} /></Dialog>
    </>
  );
}

export function RuleList({ rules, names, book, investments }: { rules: RecurringView[]; names: Names; book: Book; investments: Investments }) {
  const [editing, setEditing] = useState<RecurringView | null>(null);
  const [removing, setRemoving] = useState<RecurringView | null>(null);
  const { run, pending } = useRun();
  const pause = (rule: RecurringView) =>
    run(() => pauseRecurring({ id: rule.id, paused: !rule.paused }), () => toast(rule.paused ? `${rule.description} voltou a valer` : `${rule.description} está em pausa`));

  return (
    <>
      <ul className="divide-y divide-line">
        {rules.map((rule) => (
          <li key={rule.id} className={cx("flex items-center gap-1 py-2.5 sm:gap-2", rule.paused && "text-ink-2")}>
            <button type="button" onClick={() => setEditing(rule)} className="flex min-w-0 flex-1 items-center gap-3 rounded-control text-left">
              {rule.kind === "investment" ? <InvestmentBadge /> : <CategoryBadge category={rule.categoryId ? names.categories[rule.categoryId] : null} />}
              <span className="min-w-0 flex-1">
                <span className="name-row">
                  <span className="name font-semibold">{rule.description}</span>
                  <span className="fig col">{formatMoney(rule.amount)}</span>
                </span>
                <span className="flex flex-wrap justify-between gap-x-3 text-sm text-ink-2">
                  <span>{rule.paused ? "em pausa, " : !rule.nextDate && "terminou, "}{describeSchedule(rule, rule.nextDate)}{rule.autopay && !rule.paused && ", automático"}</span>
                  {rule.frequency !== "monthly" && rule.perMonth > 0 && <span className="col"><Amount value={rule.perMonth} /> por mês</span>}
                </span>
              </span>
            </button>
            <Menu
              label={`Opções de ${rule.description}`}
              items={[
                { label: "Editar", icon: PencilSimpleIcon, onSelect: () => setEditing(rule) },
                { label: rule.paused ? "Retomar" : "Pausar", icon: rule.paused ? PlayIcon : PauseIcon, onSelect: () => pause(rule) },
                "separator",
                { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => setRemoving(rule) },
              ]}
            />
          </li>
        ))}
      </ul>
      <Dialog open={editing !== null} onOpenChange={() => setEditing(null)} title="Editar fixo">{editing && <RecurringForm key={editing.id} book={book} investments={investments} rule={editing} onDone={() => setEditing(null)} />}</Dialog>
      <Confirm
        open={removing !== null} onOpenChange={() => setRemoving(null)} title={`Excluir ${removing?.description ?? ""}?`} action="Excluir" pending={pending}
        onConfirm={() => removing && run(() => deleteRecurring({ id: removing.id }), () => { setRemoving(null); toast("Fixo excluído"); })}
      >
        <p>{removing?.kind === "investment" ? "As próximas aplicações somem. O que já foi aplicado continua no investimento." : "Os próximos vencimentos somem. O que já foi pago ou recebido continua no seu histórico."}</p>
      </Confirm>
    </>
  );
}

const IGNORED = "fixos-ignorados";
const listeners = new Set<() => void>();
const readIgnored = () => {
  try {
    return localStorage.getItem(IGNORED) ?? "";
  } catch {
    return "";
  }
};

/** Assinaturas que a pessoa paga todo mês e ainda não cadastrou. */
export function Suggestions({ repeats, names, book, investments }: { repeats: Repeat[]; names: Names; book: Book; investments: Investments }) {
  const ignored = useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, readIgnored, () => null);
  if (ignored === null) return null;
  const list = repeats.filter((r) => !ignored.split("\n").includes(r.key)).slice(0, 5);
  if (list.length === 0) return null;
  const ignore = (key: string) => {
    try {
      localStorage.setItem(IGNORED, `${readIgnored()}\n${key}`);
    } catch {
      // Sem armazenamento a sugestão só volta na próxima visita.
    }
    listeners.forEach((fn) => fn());
  };
  return (
    <section className="rounded-panel border border-line-strong p-4 sm:p-5">
      <h2 className="text-lg">Isto se repete todo mês</h2>
      <p className="mt-1 text-sm text-ink-2">Achamos no seu histórico. Cadastrado como fixo, entra na previsão do mês.</p>
      <ul className="mt-2 divide-y divide-line">
        {list.map((r) => (
          <li key={r.key} className="flex items-center gap-3 py-2.5">
            <CategoryBadge category={r.categoryId ? names.categories[r.categoryId] : null} />
            <span className="min-w-0 flex-1"><span className="name font-semibold">{r.description}</span><span className="block text-sm text-ink-2"><Amount value={r.amount} />, {r.times} meses seguidos</span></span>
            <NewRule book={book} investments={investments} look="quiet" label="Fixo" draft={{ ...r }} />
            <IconButton label={`Ignorar ${r.description}`} onClick={() => ignore(r.key)}><XIcon size={17} /></IconButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
