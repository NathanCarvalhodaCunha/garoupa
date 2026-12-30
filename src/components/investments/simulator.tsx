"use client";

import { useState } from "react";
import { simulateGrowth, type SimulatedTax } from "@/domain/investments";
import { formatMoney, formatPercent, type Cents } from "@/domain/money";
import { plural } from "@/domain/text";
import { LineChart } from "../charts/line-chart";
import { Amount } from "../ui/basics";
import { Field, Input, MoneyInput, Select } from "../ui/controls";

type Place = "cdb" | "lci" | "savings" | "custom";

/** Juros compostos com o imposto certo e a inflação do lado, para não prometer demais. */
export function GrowthSimulator({ cdi, ipca, savings, monthly: usual }: { cdi: number; ipca: number; savings: number; monthly: Cents }) {
  const [initial, setInitial] = useState<Cents | null>(100_000);
  const [monthly, setMonthly] = useState<Cents | null>(usual || 30_000);
  const [years, setYears] = useState(10);
  const [place, setPlace] = useState<Place>("cdb");
  const [custom, setCustom] = useState("10");
  const options: Record<Place, { label: string; rate: number; tax: SimulatedTax }> = {
    cdb: { label: "CDB ou Tesouro, 100% do CDI", rate: cdi, tax: "regressive" },
    lci: { label: "LCI ou LCA, 90% do CDI", rate: ((1 + ((1 + cdi / 100) ** (1 / 252) - 1) * 0.9) ** 252 - 1) * 100, tax: "reduced" },
    savings: { label: "Poupança", rate: savings, tax: "none" },
    custom: { label: "Outra taxa", rate: Number(custom.replace(",", ".")), tax: "regressive" },
  };
  const { rate, tax } = options[place];
  const months = Math.min(50, Math.max(1, Math.round(years) || 1)) * 12;
  const valid = Number.isFinite(rate) && rate >= 0 && rate <= 100;
  const points = valid ? simulateGrowth({ initial: initial ?? 0, monthly: monthly ?? 0, yearlyRate: rate, months, tax }) : [];
  const step = months / 12 <= 2 ? 1 : 12;
  const shown = points.filter((p) => p.month % step === 0);
  const end = points.at(-1);
  const span = months / 12;
  const today = end ? Math.round(end.net / (1 + ipca / 100) ** span) : 0;
  const name = (month: number) => (month === 0 ? "Hoje" : month % 12 === 0 ? `Em ${plural(month / 12, "ano", "anos")}` : `Em ${plural(month, "mês", "meses")}`);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <div className="grid content-start gap-4 sm:grid-cols-2">
        <Field label="Começando com">{(p) => <MoneyInput {...p} value={initial} onChange={setInitial} />}</Field>
        <Field label="Guardando por mês">{(p) => <MoneyInput {...p} value={monthly} onChange={setMonthly} />}</Field>
        <Field className="sm:col-span-2" label="Por quantos anos">{(p) => <Input {...p} type="number" inputMode="numeric" min={1} max={50} value={years || ""} onChange={(e) => setYears(Number(e.target.value))} />}</Field>
        <Field className="sm:col-span-2" label="Onde">{(p) => <Select {...p} value={place} onChange={(e) => setPlace(e.target.value as Place)}>{Object.entries(options).map(([key, o]) => <option key={key} value={key}>{o.label}</option>)}</Select>}</Field>
        {place === "custom" && <Field className="sm:col-span-2" label="Taxa (% ao ano)">{(p) => <Input {...p} inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} />}</Field>}
      </div>
      <div className="min-w-0">
        {end ? (
          <>
            <p aria-live="polite" className="mb-4">
              <span className="block text-sm text-ink-2">Em {plural(span, "ano", "anos")}, já sem o imposto</span>
              <span className="fig block text-2xl">{formatMoney(end.net)}</span>
              <span className="mt-1 block max-w-[62ch] text-ink-2">
                Você terá colocado <Amount value={end.deposited} />; o resto, <Amount value={end.net - end.deposited} />, é rendimento a {formatPercent(rate / 100, 2)} ao ano.
                {" "}Com a inflação dos últimos 12 meses ({formatPercent(ipca / 100, 2)}) se repetindo, isso compra o que <Amount value={today} /> compram hoje.
              </span>
            </p>
            <LineChart
              label="Quanto o dinheiro vira, comparado com só guardar" tableHead="Quando" height={210} titles={shown.map((p) => name(p.month))}
              xLabels={shown.flatMap((p, i) => (i === 0 || i === shown.length - 1 || (shown.length > 4 && i === Math.floor((shown.length - 1) / 2)) ? [{ index: i, text: i === 0 ? "hoje" : name(p.month).replace("Em ", "") }] : []))}
              series={[{ name: "Rendendo", ink: "garoupa", area: true, values: shown.map((p) => p.net) }, { name: "Só guardando", ink: "lobo-guara", dashed: true, values: shown.map((p) => p.deposited) }]}
            />
          </>
        ) : <p className="text-ink-2">Escreva a taxa só com números, como 10,5.</p>}
      </div>
    </div>
  );
}
