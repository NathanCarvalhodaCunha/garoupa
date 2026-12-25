"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { suggestCategory } from "@/domain/categories";
import type { Cents } from "@/domain/money";
import { methodFor } from "@/domain/quick-entry";
import { FREQUENCIES, FREQUENCY_LABEL, type Frequency } from "@/domain/recurrence";
import type { EntryKind, Method } from "@/domain/types";
import { saveRecurring } from "@/server/actions/finance";
import type { RecurringView } from "@/server/services/recurring";
import type { Book } from "../entry/book";
import { CategoryField, MethodField, WalletField } from "../entry/fields";
import { Button, Field, FormError, Input, MoneyInput, Segmented, Select, Switch } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useSave } from "../use-save";

const KINDS = [{ value: "expense", label: "Gasto" }, { value: "income", label: "Receita" }] as const;

export type RecurringDraft = Partial<Pick<RecurringView, "id" | "kind" | "description" | "amount" | "walletId" | "categoryId" | "method" | "frequency" | "nextDate" | "endDate" | "autopay">>;

export function RecurringForm({ book, rule = {}, onDone }: { book: Book; rule?: RecurringDraft; onDone: () => void }) {
  const { wallets, categories, today } = book;
  const learned = useMemo(() => new Map(book.learned), [book.learned]);
  const [kind, setKind] = useState<EntryKind>(rule.kind ?? "expense");
  const [description, setDescription] = useState(rule.description ?? "");
  const [amount, setAmount] = useState<Cents | null>(rule.amount ?? null);
  const [nextDate, setNextDate] = useState(rule.nextDate ?? today);
  const [frequency, setFrequency] = useState<Frequency>(rule.frequency ?? "monthly");
  const [walletId, setWalletId] = useState(rule.walletId ?? "");
  const [method, setMethod] = useState<Method>(rule.method ?? "pix");
  const [chosen, setChosen] = useState<string | null | undefined>("categoryId" in rule ? rule.categoryId : undefined);
  const [endDate, setEndDate] = useState(rule.endDate ?? null);
  const [autopay, setAutopay] = useState(rule.autopay ?? false);
  const form = useSave(["amount", "description", "nextDate", "endDate", "walletId", "categoryId"]);

  const usable = kind === "income" ? wallets.filter((w) => !w.card) : wallets;
  const wallet = usable.find((w) => w.id === walletId) ?? usable[0];
  const options = categories.filter((c) => c.kind === kind);
  const suggested = suggestCategory(description, kind, options, learned);
  const categoryId = chosen === undefined || (chosen && !options.some((c) => c.id === chosen)) ? suggested : chosen;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!wallet) return form.fail("Crie uma conta primeiro, na tela Contas e cartões.");
    if (amount === null) return form.fail("Diga o valor.", "amount");
    form.save(
      () => saveRecurring({ id: rule.id ?? null, input: { kind, description, amount, walletId: wallet.id, categoryId, method: methodFor(wallet, method), frequency, nextDate, endDate, autopay } }),
      () => {
        toast(rule.id ? "Alteração salva" : kind === "income" ? "Receita fixa salva" : "Gasto fixo salvo");
        onDone();
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {!rule.id && <Segmented label="Tipo" value={kind} options={KINDS} onChange={(next) => { setKind(next); setChosen(undefined); }} />}
      <Field label="Valor" error={form.errorFor("amount")} hint="Se o valor varia, como na conta de luz, ponha uma média. Você ajusta ao confirmar cada mês.">
        {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus={!rule.id} className="text-xl! md:text-xl!" />}
      </Field>
      <Field label="Descrição" error={form.errorFor("description")}>
        {(p) => <Input {...p} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} placeholder={kind === "income" ? "Salário, aluguel recebido, pensão" : "Aluguel, internet, academia"} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={kind === "income" ? "Próximo recebimento" : "Próximo vencimento"} error={form.errorFor("nextDate")}>
          {(p) => <Input {...p} type="date" required value={nextDate ?? ""} onChange={(e) => setNextDate(e.target.value)} />}
        </Field>
        <Field label="Quando se repete">
          {(p) => <Select {...p} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>{FREQUENCIES.map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}</Select>}
        </Field>
        <WalletField label={kind === "income" ? "Entra em" : "Conta ou cartão"} wallets={usable} value={wallet?.id ?? ""} onChange={setWalletId} error={form.errorFor("walletId")} />
        {!wallet?.card && <MethodField value={method} onChange={setMethod} />}
        <CategoryField options={options} value={categoryId} onChange={setChosen} error={form.errorFor("categoryId")} />
      </div>
      <Switch
        checked={autopay} onChange={setAutopay} label={kind === "income" ? "Cai sozinho na conta" : "É pago sozinho"}
        hint={kind === "income" ? "No dia, entra como recebido sem você precisar confirmar." : "Débito automático ou cartão: no dia, entra como pago sem você precisar confirmar."}
      />
      <Switch checked={endDate !== null} onChange={(on) => setEndDate(on ? (nextDate ?? today) : null)} label="Tem data para acabar" />
      {endDate !== null && <Field label="Último vencimento" error={form.errorFor("endDate")}>{(p) => <Input {...p} type="date" required min={nextDate ?? today} value={endDate} onChange={(e) => setEndDate(e.target.value)} />}</Field>}
      {rule.id && <p className="text-sm text-ink-2">A mudança vale do próximo vencimento em diante. O que já foi registrado fica como está.</p>}
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : "Salvar"}</Button>
      </DialogActions>
    </form>
  );
}
