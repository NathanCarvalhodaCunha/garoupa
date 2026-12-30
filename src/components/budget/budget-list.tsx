"use client";

import { useState } from "react";
import { toast } from "sonner";
import { formatMoney, type Cents } from "@/domain/money";
import { savePreferences } from "@/server/actions/account";
import type { CategoryView } from "@/server/services/categories";
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "../icons";
import { Amount, CategoryBadge, cx, Meter } from "../ui/basics";
import { Button, Field, FormError, MoneyInput, Segmented } from "../ui/controls";
import { Dialog, DialogActions, Menu } from "../ui/overlays";
import { useSave } from "../use-save";
import { CategoryForm, RemoveCategoryForm } from "./category-form";

export interface BudgetRow {
  category: CategoryView;
  spent: Cents;
  /** Quanto costuma custar por mês, pelos meses que já acabaram. */
  usual: Cents;
}

export function BudgetList({ rows, categories, elapsed, daysLeft }: {
  rows: BudgetRow[]; elapsed?: number; daysLeft: number;
  /** Todas, e não só as desta lista: ao excluir uma, as transações podem ir para qualquer outra. */
  categories: CategoryView[];
}) {
  const [editing, setEditing] = useState<BudgetRow | null>(null);
  const [removing, setRemoving] = useState<CategoryView | null>(null);
  return (
    <>
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const { category, spent, usual } = row;
          const budget = category.budget;
          const left = budget === null ? 0 : budget - spent;
          return (
            <li key={category.id} className="flex items-center gap-2 py-3">
              <button type="button" onClick={() => setEditing(row)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-control text-left">
                <CategoryBadge category={category} />
                <span className="min-w-0 flex-1">
                  <span className="name-row">
                    <span className="name font-semibold">{category.name}</span>
                    <span className="fig col">{formatMoney(spent)}</span>
                  </span>
                  {budget !== null && budget > 0 ? (
                    <>
                      <span className="mt-1.5 mb-1 block"><Meter value={spent / budget} over={spent > budget} mark={elapsed} note={category.color} label={`Limite de ${category.name}`} /></span>
                      <span className="flex flex-wrap justify-between gap-x-3 text-sm text-ink-2">
                        <span className={cx(left < 0 && "font-semibold text-danger")}>{left < 0 ? <>Passou <Amount value={-left} /></> : <>Restam <Amount value={left} />{daysLeft > 1 && left > 0 && <>, <Amount value={Math.floor(left / daysLeft)} whole /> por dia</>}</>}</span>
                        <span>limite <Amount value={budget} whole={budget % 100 === 0} /></span>
                      </span>
                    </>
                  ) : category.kind === "expense" && usual > 0 && <span className="text-sm text-ink-2">costuma ser <Amount value={usual} whole /> por mês</span>}
                </span>
              </button>
              <Menu label={`Opções de ${category.name}`} items={[{ label: category.kind === "expense" && budget === null ? "Definir limite" : "Editar", icon: PencilSimpleIcon, onSelect: () => setEditing(row) }, "separator", { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => setRemoving(category) }]} />
            </li>
          );
        })}
      </ul>
      <Dialog open={editing !== null} onOpenChange={() => setEditing(null)} title={editing?.category.name ?? ""}>{editing && <CategoryForm key={editing.category.id} category={editing.category} usual={editing.usual} onDone={() => setEditing(null)} />}</Dialog>
      <Dialog open={removing !== null} onOpenChange={() => setRemoving(null)} title={`Excluir ${removing?.name ?? ""}?`}>
        {removing && <RemoveCategoryForm key={removing.id} category={removing} others={categories.filter((c) => c.id !== removing.id && c.kind === removing.kind)} onDone={() => setRemoving(null)} />}
      </Dialog>
    </>
  );
}

export function NewCategory({ kind, look }: { kind?: "expense" | "income"; look?: "primary" | "quiet" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} onClick={() => setOpen(true)}><PlusIcon size={17} weight="bold" aria-hidden />Nova categoria</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Nova categoria"><CategoryForm kind={kind} onDone={() => setOpen(false)} /></Dialog>
    </>
  );
}

const SOURCES = [{ value: "income", label: "O que entra" }, { value: "limit", label: "Um teto meu" }] as const;

/** Quanto vale o círculo do mês: tudo que entra, ou um teto. */
export function MonthlyLimit({ limit, income }: { limit: Cents | null; income: Cents }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<"income" | "limit">(limit === null ? "income" : "limit");
  const [amount, setAmount] = useState<Cents | null>(limit ?? (Math.round((income * 0.8) / 10_000) * 10_000 || null));
  const form = useSave(["monthlyLimit"]);
  return (
    <>
      <Button look="quiet" size="sm" onClick={() => setOpen(true)}>{limit === null ? "Definir teto" : "Mudar teto"}</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Quanto dá para gastar no mês">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (source === "limit" && amount === null) return form.fail("Diga o valor do teto.", "monthlyLimit");
            form.save(() => savePreferences({ monthlyLimit: source === "limit" ? amount : null }), () => { setOpen(false); toast(source === "limit" ? "Teto salvo" : "O mês vale tudo que entra"); });
          }}
        >
          <Segmented label="Base do mês" value={source} options={SOURCES} onChange={setSource} />
          {source === "income" ? <p className="text-ink-2">O círculo do mês vale tudo que entra: hoje, <Amount value={income} />.</p> : (
            <Field label="Teto por mês" error={form.errorFor("monthlyLimit")} hint="Um valor menor do que entra já deixa uma sobra reservada.">{(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus />}</Field>
          )}
          <FormError>{form.error}</FormError>
          <DialogActions><Button look="plain" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" pending={form.pending}>Salvar</Button></DialogActions>
        </form>
      </Dialog>
    </>
  );
}
