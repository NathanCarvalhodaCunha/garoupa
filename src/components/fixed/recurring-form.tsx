"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { suggestCategory } from "@/domain/categories";
import type { Cents } from "@/domain/money";
import { methodFor } from "@/domain/quick-entry";
import { FREQUENCIES, FREQUENCY_LABEL, type Frequency } from "@/domain/recurrence";
import type { FixedKind, Method } from "@/domain/types";
import { saveRecurring } from "@/server/actions/finance";
import type { RecurringView } from "@/server/services/recurring";
import type { Book } from "../entry/book";
import { CategoryField, MethodField, WalletField } from "../entry/fields";
import { Button, ButtonLink, Field, FormError, Input, MoneyInput, Segmented, Select, Switch } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useSave } from "../use-save";

const KINDS = [{ value: "expense", label: "Gasto" }, { value: "income", label: "Receita" }, { value: "investment", label: "Investimento" }] as const;

const TEXT: Record<FixedKind, { amount: string; next: string; last: string; wallet: string; auto: string; autoHint: string; change: string; saved: string }> = {
  expense: {
    amount: "Se o valor varia, como na conta de luz, ponha uma média. Você ajusta ao confirmar cada mês.",
    next: "Próximo vencimento", last: "Último vencimento", wallet: "Conta ou cartão",
    auto: "É pago sozinho", autoHint: "Débito automático ou cartão: no dia, entra como pago sem você precisar confirmar.",
    change: "A mudança vale do próximo vencimento em diante. O que já foi registrado fica como está.", saved: "Gasto fixo salvo",
  },
  income: {
    amount: "Se o valor varia, ponha uma média. Você ajusta ao confirmar cada mês.",
    next: "Próximo recebimento", last: "Último recebimento", wallet: "Entra em",
    auto: "Cai sozinho na conta", autoHint: "No dia, entra como recebido sem você precisar confirmar.",
    change: "A mudança vale do próximo recebimento em diante. O que já foi registrado fica como está.", saved: "Receita fixa salva",
  },
  investment: {
    amount: "Se um mês for diferente, você ajusta ao confirmar.",
    next: "Próxima aplicação", last: "Última aplicação", wallet: "Sai de",
    auto: "É aplicado sozinho", autoHint: "Aplicação programada no banco: no dia, entra como aplicado sem você precisar confirmar.",
    change: "A mudança vale da próxima aplicação em diante. O que já foi aplicado fica como está.", saved: "Investimento fixo salvo",
  },
};

export type RecurringDraft = Partial<Pick<RecurringView, "id" | "kind" | "description" | "amount" | "walletId" | "categoryId" | "method" | "frequency" | "nextDate" | "endDate" | "autopay" | "investmentId">>;

export type Investments = Array<{ id: string; name: string }>;

export function RecurringForm({ book, investments, rule = {}, onDone }: { book: Book; investments: Investments; rule?: RecurringDraft; onDone: () => void }) {
  const { wallets, categories, today } = book;
  const learned = useMemo(() => new Map(book.learned), [book.learned]);
  const [kind, setKind] = useState<FixedKind>(rule.kind ?? "expense");
  const [description, setDescription] = useState(rule.description ?? "");
  const [amount, setAmount] = useState<Cents | null>(rule.amount ?? null);
  const [nextDate, setNextDate] = useState(rule.nextDate ?? today);
  const [frequency, setFrequency] = useState<Frequency>(rule.frequency ?? "monthly");
  const [walletId, setWalletId] = useState(rule.walletId ?? "");
  const [method, setMethod] = useState<Method>(rule.method ?? "pix");
  const [chosen, setChosen] = useState<string | null | undefined>("categoryId" in rule ? rule.categoryId : undefined);
  const [investmentId, setInvestmentId] = useState(rule.investmentId ?? "");
  const [endDate, setEndDate] = useState(rule.endDate ?? null);
  const [autopay, setAutopay] = useState(rule.autopay ?? false);
  const form = useSave(["amount", "description", "nextDate", "endDate", "walletId", "categoryId", "investmentId"]);

  const text = TEXT[kind];
  const invests = kind === "investment";
  // O investimento recebe o dinheiro e dá o nome ao fixo.
  const target = invests ? (investments.find((i) => i.id === investmentId) ?? investments[0]) : null;
  const usable = kind === "expense" ? wallets : wallets.filter((w) => !w.card);
  const wallet = usable.find((w) => w.id === walletId) ?? usable[0];
  const options = categories.filter((c) => c.kind === kind);
  const suggested = invests ? null : suggestCategory(description, kind, options, learned);
  const categoryId = chosen === undefined || (chosen && !options.some((c) => c.id === chosen)) ? suggested : chosen;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!wallet) return form.fail("Crie uma conta primeiro, na tela Contas e cartões.");
    if (amount === null) return form.fail("Diga o valor.", "amount");
    form.save(
      () => saveRecurring({
        id: rule.id ?? null,
        input: {
          kind, description: target?.name ?? description, amount, walletId: wallet.id, categoryId: invests ? null : categoryId, method: methodFor(wallet, method),
          frequency, nextDate, endDate, autopay, investmentId: target?.id ?? null,
        },
      }),
      () => {
        toast(rule.id ? "Alteração salva" : text.saved);
        onDone();
      },
    );
  };

  const type = !rule.id && <Segmented label="Tipo" value={kind} options={KINDS} onChange={(next) => { setKind(next); setChosen(undefined); }} />;
  if (invests && !target) {
    return (
      <div className="space-y-4">
        {type}
        <p className="text-ink-2">Primeiro diga onde o dinheiro vai ficar, como um CDB ou o Tesouro. Cadastrado em Investimentos, ele aparece aqui para você aplicar todo mês.</p>
        <DialogActions>
          <Button look="plain" onClick={onDone}>Cancelar</Button>
          {/* Fecha antes de sair: a janela ficaria aberta por cima da outra tela. */}
          <ButtonLink href="/investimentos" onClick={onDone}>Ir para Investimentos</ButtonLink>
        </DialogActions>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {type}
      <Field label="Valor" error={form.errorFor("amount")} hint={text.amount}>
        {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus={!rule.id} className="text-xl! md:text-xl!" />}
      </Field>
      {invests ? (
        <Field label="Investimento" error={form.errorFor("investmentId")}>
          {(p) => <Select {...p} value={target!.id} onChange={(e) => setInvestmentId(e.target.value)}>{investments.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>}
        </Field>
      ) : (
        <Field label="Descrição" error={form.errorFor("description")}>
          {(p) => <Input {...p} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} placeholder={kind === "income" ? "Salário, aluguel recebido, pensão" : "Aluguel, internet, academia"} />}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={text.next} error={form.errorFor("nextDate")}>
          {(p) => <Input {...p} type="date" required value={nextDate ?? ""} onChange={(e) => setNextDate(e.target.value)} />}
        </Field>
        <Field label="Quando se repete">
          {(p) => <Select {...p} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>{FREQUENCIES.map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}</Select>}
        </Field>
        <WalletField label={text.wallet} wallets={usable} value={wallet?.id ?? ""} onChange={setWalletId} error={form.errorFor("walletId")} />
        {!invests && !wallet?.card && <MethodField value={method} onChange={setMethod} />}
        {!invests && <CategoryField options={options} value={categoryId} onChange={setChosen} error={form.errorFor("categoryId")} />}
      </div>
      <Switch checked={autopay} onChange={setAutopay} label={text.auto} hint={text.autoHint} />
      <Switch checked={endDate !== null} onChange={(on) => setEndDate(on ? (nextDate ?? today) : null)} label="Tem data para acabar" />
      {endDate !== null && <Field label={text.last} error={form.errorFor("endDate")}>{(p) => <Input {...p} type="date" required min={nextDate ?? today} value={endDate} onChange={(e) => setEndDate(e.target.value)} />}</Field>}
      {rule.id && <p className="text-sm text-ink-2">{text.change}</p>}
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : "Salvar"}</Button>
      </DialogActions>
    </form>
  );
}
