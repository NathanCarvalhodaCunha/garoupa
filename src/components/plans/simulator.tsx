"use client";

import { useState } from "react";
import { compareCashAndInstallments } from "@/domain/investments";
import { formatMoney, formatPercent, type Cents } from "@/domain/money";
import { Amount } from "../ui/basics";
import { Field, Input, MoneyInput, Select } from "../ui/controls";

/** À vista com desconto ou parcelado? Depende do que o dinheiro rende enquanto espera. */
export function CashOrInstallments({ monthlyRate }: { monthlyRate: number }) {
  const [cash, setCash] = useState<Cents | null>(90_000);
  const [total, setTotal] = useState<Cents | null>(100_000);
  const [count, setCount] = useState(10);
  const [firstIn, setFirstIn] = useState(1);
  const [rate, setRate] = useState(monthlyRate.toFixed(2).replace(".", ","));
  const parsed = Number(rate.replace(",", "."));
  const ready = cash && total && count >= 2 && count <= 120 && Number.isFinite(parsed) && parsed >= 0 && parsed < 20;
  const result = ready ? compareCashAndInstallments({ cashPrice: cash, installmentTotal: total, count, monthlyRate: parsed, firstIn }) : null;

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Preço à vista">{(p) => <MoneyInput {...p} value={cash} onChange={setCash} />}</Field>
        <Field label="Total parcelado">{(p) => <MoneyInput {...p} value={total} onChange={setTotal} />}</Field>
        <Field label="Parcelas">{(p) => <Input {...p} type="number" inputMode="numeric" min={2} max={120} value={count || ""} onChange={(e) => setCount(Number(e.target.value))} />}</Field>
        <Field label="Primeira parcela">
          {(p) => <Select {...p} value={firstIn} onChange={(e) => setFirstIn(Number(e.target.value))}><option value={0}>Na hora</option><option value={1}>Daqui a 1 mês</option><option value={2}>Daqui a 2 meses</option></Select>}
        </Field>
        <Field className="sm:col-span-2" label="Quanto seu dinheiro rende por mês (%)" hint="Já vem com o CDI de hoje, descontado o imposto.">{(p) => <Input {...p} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />}</Field>
      </div>
      <div aria-live="polite" className="mt-4 border-t border-line pt-4">
        {result ? (
          <>
            <p className="text-lg font-semibold">
              {result.difference < 100 ? "Dá no mesmo." : result.better === "cash" ? <>À vista sai <span className="fig">{formatMoney(result.difference)}</span> mais barato.</> : <>Parcelar sai <span className="fig">{formatMoney(result.difference)}</span> mais barato.</>}
            </p>
            <p className="mt-1 text-ink-2">
              {count} parcelas de <Amount value={Math.round(total! / count)} /> equivalem a <Amount value={result.presentValue} /> hoje, com o dinheiro rendendo enquanto espera.
              {" "}Pagar à vista só compensa com desconto acima de {formatPercent(result.breakEvenDiscount, 1)}.
            </p>
          </>
        ) : <p className="text-ink-2">Preencha os valores para comparar.</p>}
      </div>
    </div>
  );
}
