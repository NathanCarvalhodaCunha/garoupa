"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { Cents } from "@/domain/money";
import type { EntryKind, Note } from "@/domain/types";
import { removeCategory, saveCategory } from "@/server/actions/finance";
import type { CategoryView } from "@/server/services/categories";
import { CategoryField } from "../entry/fields";
import { CATEGORY_ICONS } from "../icons";
import { Amount, cx, tone } from "../ui/basics";
import { Button, Field, FormError, Input, MoneyInput, NotePicker, Segmented } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useSave } from "../use-save";

const KINDS = [{ value: "expense", label: "Gasto" }, { value: "income", label: "Receita" }] as const;

export function CategoryForm({ category, usual, kind: initial = "expense", onDone }: { category?: CategoryView; usual?: Cents; kind?: EntryKind; onDone: () => void }) {
  const [kind, setKind] = useState<EntryKind>(category?.kind ?? initial);
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState(category?.icon ?? "tag");
  const [color, setColor] = useState<Note>(category?.color ?? "garoupa");
  const [budget, setBudget] = useState<Cents | null>(category?.budget ?? null);
  const form = useSave(["name", "budget"]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    form.save(() => saveCategory({ id: category?.id ?? null, input: { name, kind, icon, color, budget: kind === "expense" ? budget : null } }), () => { toast(category ? "Alteração salva" : "Categoria criada"); onDone(); });
  };
  // Quem cria começa pelo nome; quem edita quase sempre quer mexer no limite.
  const nameField = <Field label="Nome" error={form.errorFor("name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus={!category} />}</Field>;
  return (
    <form onSubmit={submit} className="space-y-4">
      {!category && <Segmented label="Tipo" value={kind} options={KINDS} onChange={setKind} />}
      {!category && nameField}
      {kind === "expense" && (
        <Field label="Limite por mês (opcional)" error={form.errorFor("budget")} hint={usual ? <>Você costuma gastar <Amount value={usual} />. <button type="button" className="link" onClick={() => setBudget(Math.ceil(usual / 1000) * 1000)}>Usar como limite</button></> : undefined}>
          {(p) => <MoneyInput {...p} value={budget} onChange={setBudget} autoFocus={Boolean(category)} />}
        </Field>
      )}
      {category && nameField}
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Ícone</legend>
        <div className="flex flex-wrap gap-1.5" style={tone(color)}>
          {Object.entries(CATEGORY_ICONS).map(([key, { icon: Glyph, label }]) => (
            <label key={key} title={label} className={cx("grid size-10 cursor-pointer place-items-center rounded-control has-focus-visible:outline-2 has-focus-visible:outline-accent md:pointer-fine:size-9", key === icon ? "bg-(--tone) text-surface" : "bg-well text-ink-2 hover:text-ink")}>
              <input type="radio" name="icone" className="sr-only" checked={key === icon} onChange={() => setIcon(key)} aria-label={label} />
              <Glyph size={20} aria-hidden />
            </label>
          ))}
        </div>
      </fieldset>
      <NotePicker value={color} onChange={setColor} />
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : "Salvar"}</Button>
      </DialogActions>
    </form>
  );
}

export function RemoveCategoryForm({ category, others, onDone }: { category: CategoryView; others: CategoryView[]; onDone: () => void }) {
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const form = useSave();
  return (
    <form onSubmit={(event) => { event.preventDefault(); form.save(() => removeCategory({ id: category.id, moveTo }), () => { toast("Categoria excluída"); onDone(); }); }}>
      <p className="mb-4 text-ink-2">As transações continuam no histórico. Para onde elas vão?</p>
      <CategoryField options={others} value={moveTo} onChange={setMoveTo} />
      <div className="mt-3"><FormError>{form.error}</FormError></div>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" look="danger" pending={form.pending}>Excluir categoria</Button>
      </DialogActions>
    </form>
  );
}
