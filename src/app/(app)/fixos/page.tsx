import type { Metadata } from "next";
import { Suspense } from "react";
import { WaitingEntries } from "@/components/entry/entries";
import { FixedCalendar } from "@/components/fixed/calendar";
import { NewRule, RuleList, Suggestions } from "@/components/fixed/rules";
import { MonthNav } from "@/components/month-nav";
import { Empty, Meter, Money, PageHeader, PageSkeleton, Panel } from "@/components/ui/basics";
import { firstDay, lastDay, monthOf, shiftMonth } from "@/domain/dates";
import { needsConfirming } from "@/domain/ledger";
import { formatPercent, sum } from "@/domain/money";
import { findRepeats } from "@/domain/repeats";
import { getBook, getNames, monthParam } from "@/server/page";
import { investmentNames } from "@/server/services/investments";
import { loadLedger } from "@/server/services/ledger";
import { listRecurring, recurringCalendar } from "@/server/services/recurring";
import { listPending } from "@/server/services/transactions";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Fixos" };

export default function Page({ searchParams }: PageProps<"/fixos">) {
  return <Suspense fallback={<PageSkeleton />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }: Pick<PageProps<"/fixos">, "searchParams">) {
  const ctx = await getCtx();
  const { today } = ctx;
  const month = monthParam((await searchParams).mes, today);
  const [book, names, rules, calendar, pending, recent, investments] = await Promise.all([
    getBook(), getNames(), listRecurring(ctx), recurringCalendar(ctx, firstDay(month), lastDay(month)), listPending(ctx, lastDay(monthOf(today))),
    loadLedger(ctx, firstDay(shiftMonth(monthOf(today), -5)), today), investmentNames(ctx),
  ]);
  const active = rules.filter((r) => !r.paused && r.nextDate);
  const out = active.filter((r) => r.kind === "expense").sort(byNext);
  const inn = active.filter((r) => r.kind === "income").sort(byNext);
  const applied = active.filter((r) => r.kind === "investment").sort(byNext);
  const stopped = rules.filter((r) => r.paused || !r.nextDate);
  const leaving = sum(out.map((r) => r.perMonth));
  const entering = sum(inn.map((r) => r.perMonth));
  const investing = sum(applied.map((r) => r.perMonth));
  const share = entering > 0 ? (leaving + investing) / entering : null;
  const automatic = new Set(rules.filter((r) => r.autopay).map((r) => r.id));
  const waiting = pending.filter((e) => e.recurringId && needsConfirming(e, automatic));
  const repeats = findRepeats(recent, rules.map((r) => r.description), today);
  const shared = { book, investments };

  if (rules.length === 0) {
    return (
      <>
        <PageHeader mark="novo-fixo" title="Fixos" lead="O que entra e sai todo mês, sem você precisar lembrar."><NewRule {...shared} /></PageHeader>
        <div className="space-y-5">
          <Suggestions repeats={repeats} names={names} {...shared} />
          <Panel mark="fixos"><Empty title="Comece pelo salário e pelo aluguel" action={<div className="flex flex-wrap gap-2"><NewRule {...shared} look="quiet" label="Receita fixa" draft={{ kind: "income" }} /><NewRule {...shared} look="quiet" label="Gasto fixo" draft={{ kind: "expense" }} /></div>}>Depois inclua internet, luz, academia, assinaturas. Com eles o painel sabe quanto do mês já tem dono.</Empty></Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader mark="novo-fixo" title="Fixos"><NewRule {...shared} /></PageHeader>
      <section aria-label="Resumo" data-tutorial="fixos" className="mb-6">
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          <div><dt className="text-sm text-ink-2">Saem todo mês</dt><dd className="text-2xl"><Money value={leaving} /></dd></div>
          {investing > 0 && <div><dt className="text-sm text-ink-2">Investidos todo mês</dt><dd className="text-2xl"><Money value={investing} /></dd></div>}
          <div><dt className="text-sm text-ink-2">Entram todo mês</dt><dd className="text-2xl"><Money value={entering} /></dd></div>
          <div><dt className="text-sm text-ink-2">Nos próximos 12 meses, os gastos fixos somam</dt><dd className="text-2xl"><Money value={sum(out.map((r) => r.yearAhead))} /></dd></div>
        </dl>
        {share !== null && (
          <div className="mt-4 max-w-2xl">
            <Meter value={share} over={share > 1} label="Parte da renda fixa que já tem dono" />
            <p className="mt-1.5 text-sm text-ink-2">{share > 1 ? `Os gastos ${investing > 0 ? "e os investimentos " : ""}fixos passam do que entra todo mês.` : <>De cada R$ 100 que entram, <strong className="text-ink">R$ {Math.round(share * 100)}</strong> já têm dono ({formatPercent(share)}).</>}</p>
          </div>
        )}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Panel mark="calendario">
            <div className="mb-3"><MonthNav month={month} today={today} path="/fixos" /></div>
            <FixedCalendar
              month={month} today={today}
              items={calendar.map(({ rule, date, amount, done }) => ({
                key: `${rule.id}:${date}`, date, done, description: rule.description, amount, kind: rule.kind,
                note: rule.kind === "investment" ? "mico" : (rule.categoryId && names.categories[rule.categoryId]?.color) || "lobo-guara",
              }))}
            />
          </Panel>
          <Suggestions repeats={repeats} names={names} {...shared} />
        </div>
        <div className="min-w-0 space-y-5">
          {waiting.length > 0 && <Panel title="Falta confirmar"><WaitingEntries entries={waiting} names={names} today={today} showDate /></Panel>}
          <Panel mark="confirmar" title="Gastos fixos">{out.length ? <RuleList rules={out} names={names} {...shared} /> : <Empty title="Nenhum gasto fixo" />}</Panel>
          {applied.length > 0 && <Panel title="Investimentos fixos"><RuleList rules={applied} names={names} {...shared} /></Panel>}
          <Panel title="Receitas fixas">{inn.length ? <RuleList rules={inn} names={names} {...shared} /> : <Empty title="Nenhuma receita fixa" action={<NewRule {...shared} look="quiet" label="Adicionar salário" draft={{ kind: "income", description: "Salário" }} />} />}</Panel>
          {stopped.length > 0 && <Panel title="Em pausa ou encerrados"><RuleList rules={stopped} names={names} {...shared} /></Panel>}
        </div>
      </div>
    </>
  );
}

const byNext = (a: { nextDate: string | null }, b: { nextDate: string | null }) => (a.nextDate ?? "9").localeCompare(b.nextDate ?? "9");
