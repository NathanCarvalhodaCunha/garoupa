"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { INDEXER_LABEL, indexersFor, INVESTMENT_KIND_LABEL, INVESTMENT_KINDS, type Indexer, type InvestmentEntryKind, type InvestmentKind } from "@/domain/investments";
import type { Cents } from "@/domain/money";
import { addInvestmentEntry, saveInvestment } from "@/server/actions/finance";
import type { InvestmentView } from "@/server/services/investments";
import type { WalletView } from "@/server/services/wallets";
import { WalletField } from "../entry/fields";
import { Amount } from "../ui/basics";
import { Button, Field, FormError, Input, MoneyInput, Select } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useSave } from "../use-save";

const RATE: Partial<Record<Indexer, { label: string; hint?: string; initial: string }>> = {
  cdi: { label: "Quanto do CDI (%)", hint: "Está no nome do produto: 100%, 110%.", initial: "100" },
  selic: { label: "Taxa além da Selic (% ao ano)", hint: "No Tesouro Selic costuma ser perto de zero.", initial: "0" },
  ipca: { label: "Taxa além do IPCA (% ao ano)", initial: "6" },
  prefixed: { label: "Taxa (% ao ano)", initial: "12" },
};
const toNumber = (text: string) => (text.trim() === "" ? NaN : Number(text.trim().replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")));
const toText = (value: number) => String(value).replace(".", ",");
const hasMaturity = (kind: InvestmentKind) => kind === "cdb" || kind === "lci_lca" || kind === "treasury" || kind === "other";
const OUTSIDE = "Não descontar de nenhuma conta";

export function InvestmentForm({ item, accounts, today, onDone }: { item?: InvestmentView; accounts: WalletView[]; today: string; onDone: () => void }) {
  const [kind, setKind] = useState<InvestmentKind>(item?.kind ?? "cdb");
  const [name, setName] = useState(item?.name ?? "");
  const [institution, setInstitution] = useState(item?.institution ?? "");
  const [indexer, setIndexer] = useState<Indexer>(item?.indexer ?? "cdi");
  const [rate, setRate] = useState(item ? toText(item.rate) : "100");
  const [maturity, setMaturity] = useState(item?.maturity ?? "");
  const [amount, setAmount] = useState<Cents | null>(null);
  const [date, setDate] = useState(today);
  const [walletId, setWalletId] = useState("");
  // Se a aplicação inicial falhar, a segunda tentativa não cria outro investimento.
  const [created, setCreated] = useState<string | null>(item?.id ?? null);
  const form = useSave(["name", "institution", "rate", "maturity", "amount", "date", "walletId"]);
  const options = indexersFor(kind);
  const ask = RATE[indexer];

  const pickKind = (next: InvestmentKind) => {
    setKind(next);
    if (!indexersFor(next).includes(indexer)) pickIndexer(indexersFor(next)[0]);
  };
  const pickIndexer = (next: Indexer) => {
    setIndexer(next);
    setRate(RATE[next]?.initial ?? "0");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = ask ? toNumber(rate) : 0;
    if (!Number.isFinite(value)) return form.fail("Diga a taxa só com números.", "rate");
    if (!item && !amount) return form.fail("Diga quanto você aplicou.", "amount");
    form.save(
      async () => {
        const saved = await saveInvestment({ id: created, input: { name, institution: institution || null, kind, indexer, rate: value, maturity: hasMaturity(kind) && maturity ? maturity : null } });
        if (!saved.ok || item) return saved;
        setCreated(saved.data);
        return addInvestmentEntry({ id: saved.data, entry: { kind: "deposit", amount: amount!, date, walletId: walletId || null } });
      },
      () => { toast(item ? "Alteração salva" : "Investimento criado"); onDone(); },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo">{(p) => <Select {...p} value={kind} onChange={(e) => pickKind(e.target.value as InvestmentKind)}>{INVESTMENT_KINDS.map((k) => <option key={k} value={k}>{INVESTMENT_KIND_LABEL[k]}</option>)}</Select>}</Field>
        <Field label="Nome" error={form.errorFor("name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus={!item} placeholder="Como aparece no aplicativo" />}</Field>
        {options.length > 1 && <Field label="Como rende">{(p) => <Select {...p} value={indexer} onChange={(e) => pickIndexer(e.target.value as Indexer)}>{options.map((o) => <option key={o} value={o}>{INDEXER_LABEL[o]}</option>)}</Select>}</Field>}
        {ask && <Field label={ask.label} hint={ask.hint} error={form.errorFor("rate")}>{(p) => <Input {...p} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />}</Field>}
        <Field label="Onde está (opcional)" error={form.errorFor("institution")}>{(p) => <Input {...p} value={institution} onChange={(e) => setInstitution(e.target.value)} maxLength={60} placeholder="Banco ou corretora" />}</Field>
        {hasMaturity(kind) && <Field label="Vence em (opcional)" error={form.errorFor("maturity")}>{(p) => <Input {...p} type="date" value={maturity} onChange={(e) => setMaturity(e.target.value)} />}</Field>}
      </div>
      {indexer === "manual" && <p className="text-sm text-ink-2">O preço deste tipo muda na bolsa. Você informa quanto vale quando quiser, e a gente mostra o ganho.</p>}
      {!item && (
        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field label="Quanto aplicou" error={form.errorFor("amount")}>{(p) => <MoneyInput {...p} value={amount} onChange={setAmount} />}</Field>
          <Field label="Quando" error={form.errorFor("date")}>{(p) => <Input {...p} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
          <div className="sm:col-span-2"><WalletField label="De onde saiu" wallets={accounts} value={walletId} onChange={setWalletId} empty={OUTSIDE} error={form.errorFor("walletId")} /></div>
        </div>
      )}
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : item ? "Salvar" : "Criar investimento"}</Button>
      </DialogActions>
    </form>
  );
}

const DONE: Record<InvestmentEntryKind, string> = { deposit: "Aplicação anotada", withdrawal: "Resgate anotado", valuation: "Valor atualizado" };

export function InvestmentEntryForm({ item, kind, accounts, today, onDone }: { item: InvestmentView; kind: InvestmentEntryKind; accounts: WalletView[]; today: string; onDone: () => void }) {
  const [amount, setAmount] = useState<Cents | null>(kind === "valuation" ? item.position.gross : null);
  const [date, setDate] = useState(today);
  const [walletId, setWalletId] = useState("");
  const form = useSave(["amount", "date", "walletId"]);
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null) return form.fail("Diga o valor.", "amount");
        form.save(() => addInvestmentEntry({ id: item.id, entry: { kind, amount, date, walletId: walletId || null } }), () => { toast(DONE[kind]); onDone(); });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={kind === "valuation" ? "Quanto vale" : "Valor"} error={form.errorFor("amount")}
          hint={kind === "withdrawal" ? <button type="button" className="link" onClick={() => setAmount(item.position.gross)}>Resgatar tudo, <Amount value={item.position.gross} /></button> : undefined}
        >
          {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} autoFocus />}
        </Field>
        <Field label="Data" error={form.errorFor("date")}>{(p) => <Input {...p} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
        {kind !== "valuation" && <div className="sm:col-span-2"><WalletField label={kind === "deposit" ? "De onde saiu" : "Para onde foi"} wallets={accounts} value={walletId} onChange={setWalletId} empty={kind === "deposit" ? OUTSIDE : "Não somar em nenhuma conta"} error={form.errorFor("walletId")} /></div>}
      </div>
      {kind === "withdrawal" && item.position.taxKnown && item.position.tax + item.position.iof > 0 && <p className="text-sm text-ink-2">Anote o valor bruto. O banco desconta o imposto na hora: hoje, <Amount value={item.position.tax + item.position.iof} /> se resgatar tudo.</p>}
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{kind === "deposit" ? "Aplicar" : kind === "withdrawal" ? "Resgatar" : "Atualizar valor"}</Button>
      </DialogActions>
    </form>
  );
}
