"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { WALLET_KIND_LABEL, WALLET_KINDS, type Note, type WalletKind } from "@/domain/types";
import { saveWallet } from "@/server/actions/finance";
import type { WalletView } from "@/server/services/wallets";
import { Button, Field, FormError, Input, MoneyInput, NotePicker, Select } from "../ui/controls";
import { DialogActions } from "../ui/overlays";
import { useSave } from "../use-save";

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

const DaySelect = ({ value, onChange, ...props }: { id: string; value: number; onChange: (day: number) => void }) => (
  <Select {...props} value={value} onChange={(e) => onChange(Number(e.target.value))}>{DAYS.map((d) => <option key={d} value={d}>Dia {d}</option>)}</Select>
);

export function WalletForm({ wallet, kind: initial = "checking", onDone }: { wallet?: WalletView; kind?: WalletKind; onDone: () => void }) {
  const [kind, setKind] = useState<WalletKind>(wallet?.kind ?? initial);
  const [name, setName] = useState(wallet?.name ?? "");
  const [color, setColor] = useState<Note>(wallet?.color ?? (initial === "credit_card" ? "garca" : "garoupa"));
  const [balance, setBalance] = useState<number | null>(wallet && !wallet.card ? wallet.balance : null);
  const [creditLimit, setCreditLimit] = useState<number | null>(wallet?.creditLimit ?? null);
  const [closingDay, setClosingDay] = useState(wallet?.card?.closingDay ?? 28);
  const [dueDay, setDueDay] = useState(wallet?.card?.dueDay ?? 5);
  const form = useSave(["name", "balance", "creditLimit", "closingDay", "dueDay"]);
  const card = kind === "credit_card";
  // Cartão e conta guardam coisas diferentes: depois de criada, não troca de um para o outro.
  const kinds = WALLET_KINDS.filter((k) => !wallet || (k === "credit_card") === (wallet.kind === "credit_card"));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    form.save(
      () => saveWallet({ id: wallet?.id ?? null, input: { name, kind, color, balance: card ? null : balance, creditLimit: card ? creditLimit : null, closingDay: card ? closingDay : null, dueDay: card ? dueDay : null } }),
      () => { toast(wallet ? "Alteração salva" : card ? "Cartão criado" : "Conta criada"); onDone(); },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" error={form.errorFor("name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus={!wallet} placeholder={card ? "Nome do cartão" : "Nome do banco ou da carteira"} />}</Field>
        <Field label="Tipo">{(p) => <Select {...p} value={kind} disabled={kinds.length < 2} onChange={(e) => setKind(e.target.value as WalletKind)}>{kinds.map((k) => <option key={k} value={k}>{WALLET_KIND_LABEL[k]}</option>)}</Select>}</Field>
      </div>
      {card ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fecha no dia" error={form.errorFor("closingDay")}>{(p) => <DaySelect {...p} value={closingDay} onChange={setClosingDay} />}</Field>
            <Field label="Vence no dia" error={form.errorFor("dueDay")}>{(p) => <DaySelect {...p} value={dueDay} onChange={setDueDay} />}</Field>
          </div>
          <p className="text-sm text-ink-2">O fechamento é o melhor dia de compra: o que você gasta nele já cai na fatura seguinte.</p>
          <Field label="Limite (opcional)" error={form.errorFor("creditLimit")}>{(p) => <MoneyInput {...p} value={creditLimit} onChange={setCreditLimit} />}</Field>
        </>
      ) : (
        <Field label="Saldo de hoje" error={form.errorFor("balance")} hint={wallet ? "Diferente do banco? Ponha o valor de lá e o Garoupa acerta o ponto de partida." : "Se estiver no negativo, comece com o sinal de menos."}>
          {(p) => <MoneyInput {...p} signed value={balance} onChange={setBalance} />}
        </Field>
      )}
      <NotePicker value={color} onChange={setColor} />
      <FormError>{form.error}</FormError>
      <DialogActions>
        <Button look="plain" onClick={onDone}>Cancelar</Button>
        <Button type="submit" pending={form.pending}>{form.pending ? "Salvando…" : "Salvar"}</Button>
      </DialogActions>
    </form>
  );
}
