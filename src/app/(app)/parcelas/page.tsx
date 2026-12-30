import type { Metadata } from "next";
import { Suspense } from "react";
import { ColumnChart } from "@/components/charts/column-chart";
import { NewPlan } from "@/components/plans/new-plan";
import { PlanList } from "@/components/plans/plan-list";
import { CashOrInstallments } from "@/components/plans/simulator";
import { Empty, Money, PageHeader, PageSkeleton, Panel } from "@/components/ui/basics";
import { monthName, monthOf, monthRange, monthShort } from "@/domain/dates";
import { sum } from "@/domain/money";
import { capitalize } from "@/domain/text";
import { getNames } from "@/server/page";
import { currentCdi } from "@/server/services/rates";
import { listInstallmentPlans } from "@/server/services/transactions";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Parcelas" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

async function Content() {
  const ctx = await getCtx();
  const { today } = ctx;
  const [plans, names, cdi] = await Promise.all([listInstallmentPlans(ctx), getNames(), currentCdi(ctx.db, today)]);
  const open = plans.filter((p) => p.left > 0);
  const finished = plans.filter((p) => p.left === 0);
  // A compra que terminou neste mês também pesou nele.
  const items = plans.flatMap((p) => p.items);
  const months = monthRange(monthOf(today), 12);
  const perMonth = months.map((m) => sum(items.filter((i) => monthOf(i.date) === m).map((i) => i.amount)));
  const last = open.flatMap((p) => p.items).map((i) => i.date).sort().at(-1);
  // CDI ao mês, já sem os 20% de imposto de quem resgata entre seis meses e um ano.
  const monthlyRate = ((1 + cdi / 100) ** (1 / 12) - 1) * 100 * 0.8;

  return (
    <>
      <PageHeader title="Parcelas"><NewPlan /></PageHeader>
      {open.length > 0 && (
        <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3">
          <div><dt className="text-sm text-ink-2">Ainda por vir</dt><dd className="text-2xl"><Money value={sum(open.map((p) => p.left))} /></dd></div>
          <div><dt className="text-sm text-ink-2">Neste mês</dt><dd className="text-2xl"><Money value={perMonth[0]} /></dd></div>
          {last && <div><dt className="text-sm text-ink-2">Livre das parcelas de hoje em</dt><dd className="text-2xl font-bold [font-stretch:112%]">{monthName(monthOf(last), today)}</dd></div>}
        </dl>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Panel mark="parcelas" title="Em andamento">
            {open.length === 0 ? <Empty title="Nenhuma parcela em aberto" action={<NewPlan look="quiet" />}>Compras parceladas aparecem aqui, com quanto falta e quando acabam.</Empty> : <PlanList plans={open} names={names} today={today} />}
          </Panel>
          {finished.length > 0 && <Panel title="Quitadas"><PlanList plans={finished.slice(0, 12)} names={names} today={today} /></Panel>}
        </div>
        <div className="min-w-0 space-y-5">
          {open.length > 0 && (
            <Panel mark="peso" title="Peso nos próximos meses">
              <ColumnChart label="Soma das parcelas de cada mês" tableHead="Mês" height={190} titles={months.map((m) => capitalize(monthName(m, today)))} ticks={months.map(monthShort)} highlight={0} series={[{ name: "Parcelas", ink: "garoupa", values: perMonth }]} />
            </Panel>
          )}
          <Panel mark="a-vista" title="À vista ou parcelado?"><CashOrInstallments monthlyRate={monthlyRate} /></Panel>
        </div>
      </div>
    </>
  );
}
