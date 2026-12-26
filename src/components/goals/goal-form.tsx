"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { Cents } from "@/domain/money";
import type { Note } from "@/domain/types";
import { addGoalEntry, saveGoal } from "@/server/actions/finance";
import type { GoalView } from "@/server/services/goals";
import { Amount } from "../ui/basics";
import { Button, Field, FormError, Input, MoneyInput, NotePicker, Select } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useSave } from "../use-save";

export interface GoalDraft {
  name?: string;
  target?: Cents;
  color?: Note;
}

export function GoalForm({ goal, draft, investments, today, onDone }: {
  goal?: GoalView; draft?: GoalDraft; investments: Array<{ id: string; name: string }>; today: string; onDone: () => void;
}) {
  const [name, setName] = useState(goal?.name ?? draft?.name ?? "");
  const [target, setTarget] = useState<Cents | null>(goal?.plan.target ?? draft?.target ?? null);
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [investmentId, setInvestmentId] = useState(goal?.investmentId ?? "");
  const [color, setColor] = useState<Note>(goal?.color ?? draft?.color ?? "garoupa");
  const form = useSave(["name", "target", "deadline", "investmentId"]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (target === null) return form.fail("Diga quanto você quer juntar.", "target");
    form.save(
      () => saveGoal({ id: goal?.id ?? null, input: { name, target, deadline: deadline || null, color, investmentId: investmentId || null } }),
      () => { toast(goal ? "Alteração salva" : "Meta criada"); onDone(); },
    );
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Para quê" error={form.errorFor("name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus={!name} placeholder="Viagem, carro, reserva" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quanto juntar" error={form.errorFor("target")}>{(p) => <MoneyInput {...p} value={target} onChange={setTarget} autoFocus={Boolean(name) && !goal} />}</Field>
        <Field label="Até quando (opcional)" error={form.errorFor("deadline")}>{(p) => <Input {...p} type="date" min={goal ? undefined : today} value={deadline} onChange={(e) => setDeadline(e.target.value)} />}</Field>
      </div>
      {investments.length > 0 && (
        <Field label="Onde o dinheiro fica" error={form.errorFor("investmentId")} hint={investmentId ? "A meta anda sozinha, com os aportes e o rendimento dele." : "Você anota aqui cada vez que separar um valor."}>
          {(p) => (
            <Select {...p} value={investmentId} onChange={(e) => setInvestmentId(e.target.value)}>
              <option value="">Nas minhas contas</option>
              {investments.map((i) => <option key={i.id} value={i.id}>No investimento {i.name}</option>)}
            </Select>
          )}
        </Field>
      )}
      <NotePicker value={color} onChange={setColor} label="Cor do círculo" />
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : goal ? "Salvar" : "Criar meta"}</Button>
      </DialogActions>
    </form>
  );
}

/** Guardar ou retirar dinheiro de uma meta. */
export function GoalEntryForm({ goal, taking, today, onDone }: { goal: GoalView; taking: boolean; today: string; onDone: () => void }) {
  const [amount, setAmount] = useState<Cents | null>(null);
  const [date, setDate] = useState(today);
  const form = useSave(["amount", "date"]);
  const { perMonth, saved, remaining } = goal.plan;
  const suggestion = taking ? saved : (perMonth ?? 0) > 0 ? Math.min(perMonth!, remaining) : 0;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!amount) return form.fail("Diga o valor.", "amount");
        form.save(() => addGoalEntry({ id: goal.id, amount: taking ? -amount : amount, date }), () => {
          toast(<span><Amount value={amount} /> a {taking ? "menos" : "mais"} em {goal.name}</span>);
          onDone();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Valor" error={form.errorFor("amount")}
          hint={suggestion > 0 ? <button type="button" className="link" onClick={() => setAmount(suggestion)}>{taking ? "Retirar tudo" : "Usar o que falta por mês"}, <Amount value={suggestion} /></button> : undefined}
        >
          {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus />}
        </Field>
        <Field label="Data" error={form.errorFor("date")}>{(p) => <Input {...p} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
      </div>
      <p className="text-sm text-ink-2">{taking ? "O valor volta a contar como livre no mês." : "O dinheiro continua na sua conta. A meta só separa, para você não gastar sem querer."}</p>
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{taking ? "Retirar" : "Guardar"}</Button>
      </DialogActions>
    </form>
  );
}
