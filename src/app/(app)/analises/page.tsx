import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PeriodNav, PERIODS } from "@/components/analysis/period-nav";
import { ColumnChart } from "@/components/charts/column-chart";
import { LineChart } from "@/components/charts/line-chart";
import { ShareBars } from "@/components/charts/share-bars";
import { EntryList } from "@/components/entry/entry-list";
import { XIcon } from "@/components/icons";
import { Amount, CategoryBadge, Empty, Money, PageHeader, PageSkeleton, Panel } from "@/components/ui/basics";
import { closedMonths, monthlyFlow, weekdaySpending } from "@/domain/analysis";
import { firstDay, lastDay, maxDate, minDate, monthName, monthOf, monthRange, monthShort, shiftMonth } from "@/domain/dates";
import { tallyBy } from "@/domain/ledger";
import { formatPercent, sum } from "@/domain/money";
import { isWholeMonth } from "@/domain/outlook";
import { capitalize, plural } from "@/domain/text";
import { METHOD_LABEL, METHODS, NOTES, type LedgerEntry } from "@/domain/types";
import { getNames, one } from "@/server/page";
import { netWorthHistory } from "@/server/services/analysis";
import { loadLedger, trackingSince } from "@/server/services/ledger";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Análises" };

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const SHOWN = 8;

export default function Page({ searchParams }: PageProps<"/analises">) {
  return <Suspense fallback={<PageSkeleton />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }: Pick<PageProps<"/analises">, "searchParams">) {
  const ctx = await getCtx();
  const { today } = ctx;
  const query = await searchParams;
  const count = PERIODS.find((n) => n === Number(one(query.meses))) ?? 12;
  const current = monthOf(today);
  const asked = monthRange(shiftMonth(current, 1 - count), count);
  const ahead = monthRange(shiftMonth(current, 1), 12);
  const [names, ledger, future, worth, since] = await Promise.all([
    getNames(), loadLedger(ctx, firstDay(asked[0]), lastDay(current)), loadLedger(ctx, firstDay(ahead[0]), lastDay(ahead[11])), netWorthHistory(ctx, asked), trackingSince(ctx),
  ]);

  if (ledger.length === 0) {
    return (
      <>
        <PageHeader title="Análises" />
        <Panel mark="entrou-saiu"><Empty title="Ainda não há o que analisar">Com as primeiras semanas de lançamentos, esta tela mostra para onde o dinheiro vai, quanto sobra e o que já está comprometido nos próximos meses.</Empty></Panel>
      </>
    );
  }

  // Quem começou há pouco não precisa ver meses vazios antes do primeiro lançamento.
  const start = Math.min(Math.max(0, asked.indexOf(monthOf(ledger.reduce((min, e) => minDate(min, e.date), today)))), count - 1);
  const months = asked.slice(start);
  const flows = monthlyFlow(ledger, months);
  const closed = closedMonths(flows, today, since);
  // Enquanto não há um mês inteiro, valem os números do atual, já com o que está previsto.
  const base = closed.length ? closed : flows.slice(-1);
  const period = closed.length ? "por mês" : `em ${monthName(current, today)}`;
  const average = (pick: (f: (typeof flows)[number]) => number) => Math.round(sum(base.map(pick)) / base.length);
  const income = average((f) => f.income);
  const expense = average((f) => f.expense);
  const positive = closed.filter((f) => f.income > f.expense).length;
  const best = closed.reduce<(typeof flows)[number] | null>((top, f) => (!top || f.income - f.expense > top.income - top.expense ? f : top), null);

  const titles = months.map((m) => capitalize(monthName(m, today)));
  const ticks = months.map(monthShort);
  const expenses = ledger.filter((e) => e.kind === "expense");
  const total = sum(expenses.map((e) => e.amount));
  const byCategory = tallyBy(ledger, "expense", (e) => e.categoryId);
  const top = byCategory.length > SHOWN ? byCategory.slice(0, SHOWN - 1) : byCategory;
  const rest = sum(byCategory.slice(top.length).map((c) => c.total));
  const link = (category: string) => `/analises?meses=${count}&categoria=${category}#categoria`;

  const chosen = one(query.categoria);
  const category = chosen ? (names.categories[chosen] ?? (chosen === "sem" ? { name: "Sem categoria", icon: "tag", color: "lobo-guara" as const } : null)) : null;
  const ofCategory: LedgerEntry[] = category ? expenses.filter((e) => (e.categoryId ?? "sem") === chosen) : [];
  const counted = ofCategory.filter((e) => base.some((f) => f.month === monthOf(e.date)));

  const weekday = weekdaySpending(ledger, maxDate(firstDay(months[0]), since ?? ""), today);
  const busiest = weekday.indexOf(Math.max(...weekday));
  const order = [1, 2, 3, 4, 5, 6, 0];
  const committed = monthlyFlow(future, ahead);
  const next = committed[0];
  const nextTotal = next.fixed + next.installments;
  const invests = worth.some((p) => p.invested > 0);
  const wealth = worth.slice(start);
  const change = wealth.length > 1 ? wealth.at(-1)!.cash + wealth.at(-1)!.invested - wealth[0].cash - wealth[0].invested : 0;
  const biggest = expenses.filter((e) => !e.recurringId && !e.installment && e.date <= today).sort((a, b) => b.amount - a.amount).slice(0, 6);

  return (
    <>
      <PageHeader title="Análises"><PeriodNav months={count} category={category ? chosen : undefined} /></PageHeader>
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3">
        <div><dt className="text-sm text-ink-2">Entra {period}</dt><dd className="text-2xl"><Money value={income} /></dd></div>
        <div><dt className="text-sm text-ink-2">Sai {period}</dt><dd className="text-2xl"><Money value={expense} /></dd></div>
        <div><dt className="text-sm text-ink-2">{income >= expense ? "Sobra" : "Falta"} {period}</dt><dd className="text-2xl"><Money value={Math.abs(income - expense)} />{income > expense && <span className="ml-2 text-base text-ink-2">{formatPercent((income - expense) / income)} do que entra</span>}</dd></div>
      </dl>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel mark="entrou-saiu" title="Entrou e saiu">
          <ColumnChart
            label="Receitas e gastos de cada mês" tableHead="Mês" titles={titles} ticks={ticks} highlight={months.length - 1} fadeFrom={months.length - 1}
            series={[{ name: "Entrou", ink: "garoupa", values: flows.map((f) => f.income) }, { name: "Saiu", ink: "onca", values: flows.map((f) => f.expense) }]}
          />
          <p className="mt-3 text-ink-2">
            {closed.length > 1 && best ? <>Sobrou dinheiro em {positive} de {plural(closed.length, "mês fechado", "meses fechados")}. O melhor foi {monthName(best.month, today)}, com <Amount value={best.income - best.expense} whole />. </> : null}
            {closed.length > 0 && !isWholeMonth(months[0], since) && <>As médias contam a partir de {monthName(closed[0].month, today)}, o primeiro mês anotado por inteiro. </>}
            {capitalize(monthName(current, today))} ainda não acabou: inclui o que está previsto.
          </p>
        </Panel>

        {wealth.length > 1 && (
          <Panel title="Patrimônio">
            <LineChart
              label="Contas e investimentos menos as dívidas do cartão, no fim de cada mês" tableHead="Mês" titles={titles}
              xLabels={ticks.map((text, index) => ({ index, text, strong: index === ticks.length - 1, hideOnSmall: ticks.length > 8 && (ticks.length - 1 - index) % 2 === 1 })).filter((l) => ticks.length <= 12 || (ticks.length - 1 - l.index) % 3 === 0)}
              series={[{ name: "Tudo", ink: "garoupa", area: true, values: wealth.map((p) => p.cash + p.invested) }, ...(invests ? [{ name: "Investimentos", ink: "onca" as const, values: wealth.map((p) => p.invested) }] : [])]}
            />
            <p className="mt-3 text-ink-2">Contas e investimentos, menos o que você deve nos cartões. {change >= 0 ? "Cresceu" : "Caiu"} <Amount value={Math.abs(change)} whole /> no período.</p>
          </Panel>
        )}

        <Panel mark="para-onde" title="Para onde foi">
          <ShareBars
            total={total}
            items={[
              ...top.map((c) => {
                const info = c.key ? names.categories[c.key] : null;
                return { key: c.key ?? "sem", name: info?.name ?? "Sem categoria", value: c.total, note: info?.color ?? ("lobo-guara" as const), href: link(c.key ?? "sem"), icon: <CategoryBadge category={info} size="sm" /> };
              }),
              ...(rest > 0 ? [{ key: "outras", name: `Outras ${byCategory.length - top.length}`, value: rest, note: "lobo-guara" as const, icon: <CategoryBadge category={null} size="sm" /> }] : []),
            ]}
          />
          <p className="mt-4 text-sm text-ink-2">Escolha uma categoria para ver mês a mês.</p>
        </Panel>

        <div className="space-y-5">
          {category && (
            <Panel id="categoria" title={<span className="flex items-center gap-2.5"><CategoryBadge category={category} size="sm" />{category.name}</span>} aside={<Link href={`/analises?meses=${count}`} scroll={false} aria-label="Fechar categoria" className="grid size-9 place-items-center rounded-control hover:bg-well"><XIcon size={18} /></Link>}>
              <ColumnChart label={`${category.name} em cada mês`} tableHead="Mês" height={180} titles={titles} ticks={ticks} highlight={months.length - 1} fadeFrom={months.length - 1} series={[{ name: category.name, ink: category.color, values: monthlyFlow(ofCategory, months).map((f) => f.expense) }]} />
              <p className="mt-3 text-ink-2">
                {counted.length === 0 ? `Nenhum gasto ${closed.length ? "nos meses que entram na média" : period}.`
                  : <>{closed.length > 0 && "Em média, "}<Money value={Math.round(sum(counted.map((e) => e.amount)) / base.length)} className="text-ink" /> {period}, com {plural(counted.length, "lançamento", "lançamentos")}.</>}
              </p>
            </Panel>
          )}
          <Panel title="De que é feito o gasto">
            <ColumnChart
              stacked label="Gasto fixo, parcelado e do dia a dia em cada mês" tableHead="Mês" height={210} titles={titles} ticks={ticks} highlight={months.length - 1} fadeFrom={months.length - 1} totalName="Total"
              series={[{ name: "Fixos", ink: "garoupa", values: flows.map((f) => f.fixed) }, { name: "Parcelas", ink: "onca", values: flows.map((f) => f.installments) }, { name: "Dia a dia", ink: "garca", values: flows.map((f) => f.daily) }]}
            />
            {expense > 0 && <p className="mt-3 text-ink-2">Os fixos levam {formatPercent(average((f) => f.fixed) / expense)} do gasto. O dia a dia, que dá para mexer já, soma <Amount value={average((f) => f.daily)} whole /> {period}.</p>}
          </Panel>
        </div>

        <Panel title="O que já está comprometido">
          <ColumnChart
            stacked label="Gastos fixos e parcelas dos próximos doze meses" tableHead="Mês" height={210} titles={ahead.map((m) => capitalize(monthName(m, today)))} ticks={ahead.map(monthShort)} totalName="Total"
            series={[{ name: "Fixos", ink: "garoupa", values: committed.map((f) => f.fixed) }, { name: "Parcelas", ink: "onca", values: committed.map((f) => f.installments) }]}
          />
          <p className="mt-3 text-ink-2">
            {capitalize(monthName(ahead[0], today))} já começa com <Amount value={nextTotal} whole /> de compromissos{next.income > 0 ? `, ${formatPercent(nextTotal / next.income)} das receitas fixas do mês` : ""}.
          </p>
        </Panel>

        <Panel title="Dia da semana">
          <ColumnChart label="Gasto médio do dia a dia em cada dia da semana" tableHead="Dia" height={210} titles={order.map((d) => capitalize(WEEKDAYS[d]))} ticks={order.map((d) => WEEKDAYS[d].slice(0, 3))} highlight={order.indexOf(busiest)} series={[{ name: "Média por dia", ink: "garoupa", values: order.map((d) => weekday[d]) }]} />
          {weekday[busiest] > 0 && <p className="mt-3 text-ink-2">{capitalize(WEEKDAYS[busiest])} é o dia que mais pesa: <Amount value={weekday[busiest]} whole /> em média, sem contar fixos e parcelas.</p>}
        </Panel>

        <Panel title="Como você paga">
          <ShareBars total={total} items={tallyBy(ledger, "expense", (e) => e.method).map((m) => ({ key: m.key, name: METHOD_LABEL[m.key], value: m.total, note: NOTES[METHODS.indexOf(m.key)] ?? "lobo-guara" }))} />
        </Panel>

        <Panel title="Maiores compras à vista" aside={`desde ${monthName(months[0], today)}`}>
          {biggest.length === 0 ? <p className="text-ink-2">Só gastos fixos e parcelas até agora.</p> : <EntryList entries={biggest} names={names} today={today} showDate />}
        </Panel>
      </div>
    </>
  );
}
