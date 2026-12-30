"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { invoiceMonthFor, invoicePeriod } from "@/domain/cards";
import { suggestCategory } from "@/domain/categories";
import { formatDate, shiftMonth } from "@/domain/dates";
import { splitCents, type Cents } from "@/domain/money";
import { methodFor } from "@/domain/quick-entry";
import { FREQUENCIES, FREQUENCY_LABEL, type Frequency } from "@/domain/recurrence";
import type { LedgerEntry, Method, TransactionKind } from "@/domain/types";
import { deleteTransaction, saveRecurring, saveTransaction, saveTransfer } from "@/server/actions/finance";
import { Amount } from "../ui/basics";
import { Button, Field, FormError, Input, MoneyInput, Segmented, Select, Switch } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useRun, useSave } from "../use-save";
import { lastWallet, rememberWallet, type Book } from "./book";
import { CategoryField, MethodField, WalletField } from "./fields";
import type { Draft } from "./store";

const KINDS = [{ value: "expense", label: "Gasto" }, { value: "income", label: "Receita" }, { value: "transfer", label: "Transferência" }] as const;
const REPEATS = { expense: [{ value: "once", label: "Uma vez" }, { value: "split", label: "Parcelado" }, { value: "fixed", label: "Fixo" }], income: [{ value: "once", label: "Uma vez" }, { value: "fixed", label: "Fixa" }] } as const;
type Repeat = "once" | "split" | "fixed";

const SAVED: Record<TransactionKind, string> = { expense: "Gasto salvo", income: "Receita salva", transfer: "Transferência salva" };

export function EntryForm({ book, draft, entry, transferId, onDone }: { book: Book; draft?: Partial<Draft>; entry?: LedgerEntry; transferId?: string; onDone: () => void }) {
  const { wallets, categories, today } = book;
  const learned = useMemo(() => new Map(book.learned), [book.learned]);
  // Investimento nunca chega aqui: ele não é uma transação.
  const [kind, setKind] = useState<TransactionKind>(entry && entry.kind !== "investment" ? entry.kind : (draft?.kind ?? "expense"));
  const [description, setDescription] = useState(entry?.description ?? draft?.description ?? "");
  const [amount, setAmount] = useState<Cents | null>(entry?.amount ?? draft?.amount ?? null);
  const [date, setDate] = useState(entry?.date ?? draft?.date ?? today);
  const [walletId, setWalletId] = useState(() => entry?.walletId ?? draft?.walletId ?? wallets.find((w) => w.id === lastWallet())?.id ?? wallets[0]?.id ?? "");
  const [toWalletId, setToWalletId] = useState(draft?.toWalletId ?? "");
  const [method, setMethod] = useState<Method>(entry?.method ?? draft?.method ?? methodFor(wallets.find((w) => w.id === walletId) ?? { kind: "checking" }));
  // undefined: ninguém escolheu ainda, então vale a sugestão.
  const [chosen, setChosen] = useState<string | null | undefined>(entry ? entry.categoryId : (draft?.categoryId ?? undefined));
  const [repeat, setRepeat] = useState<Repeat>(draft?.installments && draft.installments > 1 ? "split" : "once");
  const [count, setCount] = useState(draft?.installments && draft.installments > 1 ? draft.installments : 2);
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [autopay, setAutopay] = useState(false);
  const [settled, setSettled] = useState<boolean | null>(entry ? entry.status === "done" : null);
  const [invoice, setInvoice] = useState<string | null>(entry?.invoiceMonth ?? draft?.invoiceMonth ?? null);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(entry?.notes));
  const form = useSave(["amount", "description", "date", "walletId", "toWalletId", "fromWalletId", "categoryId", "installments"]);
  const { run } = useRun();

  // Receita no cartão é estorno: dá para escolher, mas nunca vem marcada.
  const [picked, setPicked] = useState(Boolean(entry));
  const usable = kind === "transfer" ? wallets.filter((w) => !w.card) : wallets;
  const natural = usable.filter((w) => kind === "expense" || !w.card);
  const wallet = (picked ? usable : natural).find((w) => w.id === walletId) ?? natural[0];
  const target = wallets.find((w) => w.id === toWalletId);
  const options = categories.filter((c) => c.kind === kind);
  const suggested = kind === "transfer" ? null : suggestCategory(description, kind, options, learned);
  const categoryId = chosen === undefined || (chosen && !options.some((c) => c.id === chosen)) ? suggested : chosen;
  const isPaid = settled ?? date <= today;
  // Veio do botão "Pagar fatura": o pagamento é daquela fatura.
  const payingInvoice = target?.card && target.id === draft?.toWalletId ? (draft.invoiceMonth ?? null) : null;
  const invoiceMonth = wallet?.card ? (invoice ?? invoiceMonthFor(date, wallet.card)) : null;

  const pickWallet = (id: string) => {
    setPicked(true);
    setWalletId(id);
    const next = wallets.find((w) => w.id === id);
    if (next) setMethod(methodFor(next, method));
    setInvoice(null);
  };

  const finish = (message: string, ids?: string[]) => {
    if (wallet) rememberWallet(wallet.id);
    toast(message, ids ? { action: { label: "Desfazer", onClick: () => run(() => deleteTransaction({ id: ids[0], scope: "all" })) } } : undefined);
    onDone();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!wallet) return form.fail("Crie uma conta primeiro, na tela Contas.");
    if (amount === null) return form.fail("Diga o valor.", "amount");
    if (kind === "transfer") {
      if (!target) return form.fail("Escolha para onde vai.", "toWalletId");
      return form.save(
        () => saveTransfer({ id: transferId ?? null, input: { fromWalletId: wallet.id, toWalletId: target.id, amount, date, description, invoiceMonth: payingInvoice } }),
        (id) => finish(transferId ? "Alteração salva" : target.card ? "Pagamento da fatura salvo" : SAVED.transfer, transferId ? undefined : [id]),
      );
    }
    if (repeat === "fixed") {
      return form.save(
        () => saveRecurring({ id: null, input: { kind, description, amount, walletId: wallet.id, categoryId, method, frequency, nextDate: date, endDate: null, autopay, investmentId: null } }),
        () => finish(kind === "income" ? "Receita fixa salva" : "Gasto fixo salvo"),
      );
    }
    form.save(
      () => saveTransaction({
        id: entry?.transactionId ?? null,
        input: { kind, description, amount, date, walletId: wallet.id, categoryId, method, paid: isPaid, installments: repeat === "split" ? count : 1, invoiceMonth: repeat === "split" ? null : invoice, notes },
      }),
      (ids) => finish(entry ? "Alteração salva" : SAVED[kind], entry ? undefined : ids),
    );
  };

  const parts = repeat === "split" && amount !== null && count > 1 && amount >= count ? splitCents(amount, count) : null;

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Quem clicou em transferir ou pagar fatura já disse o tipo. */}
      {!entry && draft?.kind !== "transfer" && <Segmented mark="tipo" label="Tipo" value={kind} options={KINDS} onChange={(next) => { setKind(next); setChosen(undefined); if (repeat === "split") setRepeat("once"); }} />}

      <Field label={repeat === "split" ? "Valor total" : "Valor"} error={form.errorFor("amount")}>
        {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus={!entry} className="text-xl! md:text-xl!" />}
      </Field>

      {kind === "transfer" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <WalletField label="Sai de" wallets={usable} value={wallet?.id ?? ""} onChange={setWalletId} error={form.errorFor("fromWalletId")} />
          <Field label="Vai para" error={form.errorFor("toWalletId")} hint={payingInvoice ? `Fatura que vence em ${formatDate(invoicePeriod(payingInvoice, target!.card!).dueOn)}.` : target?.card ? "Vai para a fatura mais antiga em aberto." : undefined}>
            {(p) => (
              <Select {...p} value={toWalletId} onChange={(e) => setToWalletId(e.target.value)}>
                <option value="">Escolha</option>
                {wallets.filter((w) => w.id !== wallet?.id).map((w) => <option key={w.id} value={w.id}>{w.card ? `${w.name} (pagar fatura)` : w.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
      ) : (
        <Field label="Descrição" error={form.errorFor("description")}>
          {(p) => <Input {...p} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} placeholder={kind === "income" ? "Salário, venda, reembolso" : "Mercado, farmácia, cinema"} />}
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={repeat === "fixed" ? (kind === "income" ? "Próximo recebimento" : "Próximo vencimento") : repeat === "split" ? "Data da compra" : "Data"} error={form.errorFor("date")}>
          {(p) => <Input {...p} type="date" value={date} onChange={(e) => { setDate(e.target.value); setInvoice(null); }} required />}
        </Field>
        {kind !== "transfer" && <CategoryField options={options} value={categoryId} onChange={setChosen} error={form.errorFor("categoryId")} hint={chosen === undefined && suggested ? "Escolhida pela descrição." : undefined} />}
        {kind !== "transfer" && <WalletField label={kind === "income" ? "Entra em" : "Conta ou cartão"} wallets={usable} nameOf={(w) => (kind === "income" && w.card ? `${w.name} (estorno)` : w.name)} value={wallet?.id ?? ""} onChange={pickWallet} error={form.errorFor("walletId")} />}
        {kind !== "transfer" && !wallet?.card && <MethodField value={method} onChange={setMethod} />}
        {kind !== "transfer" && wallet?.card && invoiceMonth && repeat === "once" && (
          <Field label="Fatura">
            {(p) => (
              <Select {...p} value={invoiceMonth} onChange={(e) => setInvoice(e.target.value)}>
                {[-1, 0, 1].map((n) => shiftMonth(invoiceMonthFor(date, wallet.card!), n)).map((m) => <option key={m} value={m}>Vence em {formatDate(invoicePeriod(m, wallet.card!).dueOn)}</option>)}
              </Select>
            )}
          </Field>
        )}
      </div>

      {kind !== "transfer" && !entry && <Segmented mark="repeticao" label="Repetição" value={repeat} options={REPEATS[kind]} onChange={setRepeat} />}

      {repeat === "split" && kind === "expense" && (
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Field label="Em quantas vezes" error={form.errorFor("installments")}>
            {(p) => <Input {...p} type="number" inputMode="numeric" min={2} max={120} required value={count || ""} onChange={(e) => setCount(Number(e.target.value))} />}
          </Field>
          {parts && <p className="pb-2 text-ink-2">{parts[0] === parts[count - 1] ? <>{count} de <strong className="text-ink"><Amount value={parts[0]} /></strong></> : <>1 de <strong className="text-ink"><Amount value={parts[0]} /></strong> e as outras de <strong className="text-ink"><Amount value={parts[count - 1]} /></strong></>}</p>}
        </div>
      )}
      {repeat === "fixed" && kind !== "transfer" && (
        <div className="space-y-3">
          <Field label="Quando se repete">
            {(p) => <Select {...p} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>{FREQUENCIES.map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}</Select>}
          </Field>
          <Switch checked={autopay} onChange={setAutopay} label={kind === "income" ? "Cai sozinho na conta" : "É pago sozinho"} hint={kind === "income" ? "No dia, entra como recebido sem você precisar confirmar." : "Débito automático ou cartão: no dia, entra como pago sem você precisar confirmar."} />
        </div>
      )}
      {repeat === "once" && kind !== "transfer" && !wallet?.card && date <= today && (
        <Switch checked={isPaid} onChange={setSettled} label={kind === "income" ? "Já recebi" : "Já paguei"} />
      )}

      {kind !== "transfer" && repeat !== "fixed" && (showNotes ? (
        <Field label="Observação">{(p) => <textarea {...p} className="field" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      ) : (
        <Button look="plain" size="sm" className="-ml-3" onClick={() => setShowNotes(true)}>Adicionar observação</Button>
      ))}

      {entry?.installment && <p className="text-sm text-ink-2">Parcela {entry.installment.number} de {entry.installment.count}. Descrição e categoria mudam em todas as parcelas; valor e data, só nesta.</p>}
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : "Salvar"}</Button>
      </DialogActions>
    </form>
  );
}
