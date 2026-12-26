import { bestPurchaseWindow } from "@/domain/cards";
import { formatDayMonth, monthName, monthShort } from "@/domain/dates";
import { simulateGrowth } from "@/domain/investments";
import { formatMoney, sum } from "@/domain/money";
import { capitalize } from "@/domain/text";
import { Rosette } from "../brand/rosette";
import { ColumnChart } from "../charts/column-chart";
import { LineChart } from "../charts/line-chart";
import { CheckCircleIcon, InfoIcon, LightningIcon } from "../icons";
import { MonthSummary } from "../panel/month-summary";
import { NAV } from "../shell/routes";
import { BigMoney, CategoryBadge, cx, Meter, Money, Panel, WalletBadge } from "../ui/basics";
import { CARD, DUE, INVOICES, OUTLOOK, PACE, TODAY, USUAL } from "./example";

const NOTICES = [
  { icon: CheckCircleIcon, color: "text-good", title: `${formatMoney(USUAL[PACE.length - 1] - PACE.at(-1)!, { whole: true })} abaixo do costume`, detail: "Comparado com a média dos três meses anteriores até o dia 17." },
  { icon: LightningIcon, color: "text-warn", title: "Streaming ficou mais caro", detail: "Passou de R$ 39,90 para R$ 44,90 em fevereiro." },
  { icon: InfoIcon, color: "text-accent", title: "A fatura fecha em 10 dias", detail: "O que você comprar depois do dia 27 só vence em maio." },
];

/** O painel como ele é, com os mesmos gráficos e listas do sistema. */
export function MonthScreen() {
  return (
    <div role="group" aria-label="Exemplo do painel, com dados fictícios" className="overflow-hidden rounded-sheet border border-line-strong bg-page shadow-[0_30px_60px_-40px_rgb(3_12_18/0.55)] lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]">
      <ul aria-label="Telas do sistema" className="hidden flex-col gap-0.5 border-r border-line p-3 pt-5 lg:flex">
        {NAV.map((item) => (
          <li key={item.href} className={cx("flex min-h-9 items-center gap-3 rounded-control px-3 text-[0.95rem]", item.href === "/painel" ? "bg-surface font-semibold" : "text-ink-2")}>
            <item.icon size={20} weight={item.href === "/painel" ? "fill" : "regular"} className={cx("shrink-0", item.href === "/painel" && "text-accent")} aria-hidden />{item.label}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 p-3 sm:grid-cols-2 sm:gap-4 sm:p-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:max-xl:[&>:first-child]:col-span-2">
        <MonthSummary demo outlook={OUTLOOK} note="garoupa" today={TODAY} />
        <Panel title="Próximos vencimentos">
          <ul className="divide-y divide-line">
            {DUE.map((bill) => (
              <li key={bill.name} className="flex items-center gap-3 py-2.5">
                <CategoryBadge category={bill} />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{bill.name}</span><span className="block text-sm text-ink-2">{bill.detail}</span></span>
                <Money value={bill.value} sign={bill.income} className={bill.income ? "text-good" : ""} />
              </li>
            ))}
          </ul>
        </Panel>
        {/* Num celular, os dois quadros de cima já contam a história. */}
        <Panel title="Ritmo dos gastos" aside="soma dia a dia" className="max-sm:hidden sm:max-xl:order-last sm:max-xl:col-span-2">
          <LineChart
            label="Gasto acumulado em março" tableHead="Dia" height={230} titles={USUAL.map((_, i) => `Dia ${i + 1}`)}
            xLabels={[1, 8, 15, 22, 31].map((d) => ({ index: d - 1, text: String(d) }))}
            series={[
              { name: "Março", ink: "garoupa", area: true, values: USUAL.map((_, i) => PACE[i] ?? null) },
              { name: "Média dos 3 meses antes", ink: "ink", dashed: true, values: USUAL },
            ]}
          />
        </Panel>
        <Panel title="Vale olhar" className="max-sm:hidden">
          <ul className="divide-y divide-line">
            {NOTICES.map(({ icon: Glyph, color, title, detail }) => (
              <li key={title} className="flex gap-3 py-3">
                <Glyph size={21} weight="fill" className={cx("mt-0.5 shrink-0", color)} aria-hidden />
                <span className="min-w-0"><span className="block font-semibold">{title}</span><span className="block text-sm text-ink-2">{detail}</span></span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

export function CardScreen() {
  const { closesOn, dueIfBoughtToday, dueIfBoughtAfterClosing } = bestPurchaseWindow(TODAY, CARD);
  const used = sum(INVOICES.installments) + sum(INVOICES.purchases);
  const limit = 600_000;
  return (
    <div role="group" aria-label="Exemplo da tela do cartão, com dados fictícios" className="min-w-0 rounded-panel bg-surface p-5 sm:p-7">
      <div className="flex items-center gap-3">
        <WalletBadge wallet={{ kind: "credit_card", color: "garca" }} />
        <p className="flex-1 text-lg font-bold [font-stretch:112%]">Cartão do dia a dia</p>
        <p className="text-right text-sm text-ink-2">fecha dia {CARD.closingDay}<br />vence dia {CARD.dueDay}</p>
      </div>
      <div className="mt-6 mb-2 flex justify-between gap-4 text-sm text-ink-2"><span>Usado do limite</span><span><Money value={used} className="text-ink" /> de {formatMoney(limit)}</span></div>
      <Meter value={used / limit} note="garca" label="Limite usado" />
      <div className="mt-7">
        <ColumnChart
          stacked label="Quanto cada fatura já tem" tableHead="Fatura" totalName="Total" height={220}
          titles={INVOICES.months.map((m) => `Fatura de ${monthName(m, TODAY)}`)} ticks={INVOICES.months.map((m) => capitalize(monthShort(m)))}
          series={[{ name: "Parcelas", ink: "garoupa", values: INVOICES.installments }, { name: "Compras do mês", ink: "onca", values: INVOICES.purchases }]}
        />
      </div>
      <p className="mt-5 border-t border-line pt-4">Comprando até <strong>{formatDayMonth(closesOn)}</strong>, você paga em {formatDayMonth(dueIfBoughtToday)}. Depois disso, só em <strong>{formatDayMonth(dueIfBoughtAfterClosing)}</strong>.</p>
    </div>
  );
}

const GOALS = [
  { name: "Viagem para a praia", color: "tartaruga", saved: 224_000, target: 350_000, advice: "Faltam R$ 1.260,00. Guardando R$ 315,00 por mês, como até agora, fecha em julho." },
  { name: "Reserva de emergência", color: "beija-flor", saved: 315_000, target: 900_000, advice: "Guarde R$ 650,00 por mês para chegar em dezembro. Você está no ritmo." },
] as const;

export function GoalScreen() {
  return (
    <ul className="flex flex-col gap-5">
      {GOALS.map((goal) => {
        const share = goal.saved / goal.target;
        return (
          <li key={goal.name} className="flex flex-1 flex-col justify-center rounded-panel bg-page p-5 sm:p-7">
            <div className="flex items-center justify-between gap-5">
              <div className="@container min-w-0 flex-1">
                <p className="text-lg font-bold [font-stretch:112%]">{goal.name}</p>
                <BigMoney value={goal.saved} className="mt-2 [--size:var(--text-3xl)]" />
                <p className="mt-1.5 text-ink-2">de {formatMoney(goal.target)}</p>
              </div>
              <Rosette note={goal.color} className="w-28 shrink-0 sm:w-36" label={`${Math.round(share * 100)}% da meta ${goal.name}`} parts={[{ ink: "free", share }, { ink: "gone", share: 1 - share }]} />
            </div>
            <p className="mt-4 text-ink-2">{goal.advice}</p>
          </li>
        );
      })}
    </ul>
  );
}

export function GrowthScreen() {
  const points = simulateGrowth({ initial: 100_000, monthly: 30_000, yearlyRate: 10, months: 120, tax: "regressive" }).filter((p) => p.month % 12 === 0);
  const end = points.at(-1)!;
  return (
    <div className="min-w-0 rounded-panel bg-surface p-5 sm:p-7">
      <p className="text-ink-2">R$ 300 por mês durante 10 anos, a 10% ao ano</p>
      <p className="fig-xl mt-1 text-[clamp(1.5rem,8vw,1.875rem)]">{formatMoney(end.net)}</p>
      <p className="mt-1 mb-6 text-ink-2">Já sem o imposto de renda. Do total, {formatMoney(end.net - end.deposited)} são rendimento.</p>
      <LineChart
        label="Quanto o dinheiro vira, comparado com só guardar" tableHead="Quando" height={210}
        titles={points.map((p) => (p.month === 0 ? "Hoje" : `Em ${p.month / 12} ${p.month === 12 ? "ano" : "anos"}`))}
        xLabels={[{ index: 0, text: "hoje" }, { index: 5, text: "5 anos" }, { index: 10, text: "10 anos" }]}
        series={[{ name: "Rendendo", ink: "garoupa", area: true, values: points.map((p) => p.net) }, { name: "Só guardando", ink: "lobo-guara", dashed: true, values: points.map((p) => p.deposited) }]}
      />
    </div>
  );
}
