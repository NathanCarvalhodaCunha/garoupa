import type { Metadata } from "next";
import { Suspense } from "react";
import { BudgetList, MonthlyLimit, NewCategory, type BudgetRow } from "@/components/budget/budget-list";
import { MonthNav } from "@/components/month-nav";
import { Amount, Empty, Meter, Money, PageHeader, PageSkeleton, Panel } from "@/components/ui/basics";
import { monthName, monthOf } from "@/domain/dates";
import { tallyBy } from "@/domain/ledger";
import { allocateMonth, monthOutlook, usualSpending } from "@/domain/outlook";
import { getCategories, monthParam } from "@/server/page";
import { loadHistory, loadMonth, savedInMonth } from "@/server/services/ledger";
import { expenseFrequencies } from "@/server/services/recurring";
import { leftBehind } from "@/server/services/transactions";
import { getCtx, getPrefs } from "@/server/session";

export const metadata: Metadata = { title: "Orçamento" };

export default function Page({ searchParams }: PageProps<"/orcamento">) {
  return <Suspense fallback={<PageSkeleton />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }: Pick<PageProps<"/orcamento">, "searchParams">) {
  const ctx = await getCtx();
  const { today } = ctx;
  const month = monthParam((await searchParams).mes, today);
  const current = month === monthOf(today);
  const [prefs, categories, entries, { whole: history, since }, fixed, saved, late] = await Promise.all([
    getPrefs(), getCategories(), loadMonth(ctx, month), loadHistory(ctx, month), expenseFrequencies(ctx, month), savedInMonth(ctx, month),
    current ? leftBehind(ctx) : [],
  ]);
  // As mesmas contas do Painel: o que ficou para trás sai do dinheiro deste mês, mas não do limite da categoria.
  const outlook = monthOutlook({ month, today, entries: [...late, ...entries], history, since, limit: prefs.monthlyLimit, saved });
  const totals = (kind: "expense" | "income") => new Map(tallyBy(entries, kind, (e) => e.categoryId).map((t) => [t.key, t.total]));
  const [spent, received, usual] = [totals("expense"), totals("income"), usualSpending(history, fixed)];
  const row = (category: (typeof categories)[number]): BudgetRow => ({
    category, spent: (category.kind === "expense" ? spent : received).get(category.id) ?? 0, usual: usual.get(category.id) ?? 0,
  });
  const rows = categories.filter((c) => c.kind === "expense").map(row);
  const limited = rows.filter((r) => r.category.budget).sort((a, b) => b.spent / b.category.budget! - a.spent / a.category.budget!);
  const free = rows.filter((r) => !r.category.budget).sort((a, b) => b.spent - a.spent || b.usual - a.usual);
  const plan = allocateMonth(outlook, limited.map((r) => ({ budget: r.category.budget!, spent: r.spent })));
  const uncategorized = spent.get(null) ?? 0;

  return (
    <>
      <PageHeader title="Orçamento"><MonthNav month={month} today={today} path="/orcamento" /></PageHeader>
      <section aria-label="Teto do mês" data-tutorial="teto" className="mb-6 max-w-3xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm text-ink-2">{outlook.baseSource === "limit" ? "Seu teto" : "Entra no mês"}</p><p className="text-2xl"><Money value={outlook.base} /></p></div>
          <MonthlyLimit limit={prefs.monthlyLimit} income={outlook.income.total} />
        </div>
        {outlook.base > 0 && limited.length > 0 && (
          <>
            <div className="mt-3"><Meter value={1 - plan.left / outlook.base} over={plan.left < 0} label="Parte do mês que já tem destino" /></div>
            <p className="mt-1.5 text-sm text-ink-2">
              Os limites somam <Money value={plan.planned} className="text-ink" />{plan.outside > 0 && <> e os outros gastos do mês, <Money value={plan.outside} className="text-ink" /></>}.{" "}
              {(plan.saved > 0 || outlook.investing > 0) && (
                <>
                  Você {plan.saved > 0 && <>guardou <Money value={plan.saved} className="text-ink" /></>}
                  {plan.saved > 0 && outlook.investing > 0 && " e ainda "}
                  {outlook.investing > 0 && <>vai investir <Money value={outlook.investing} className="text-ink" /></>}.{" "}
                </>
              )}
              {plan.left >= 0 ? <>Sobram <Money value={plan.left} className="text-ink" /> sem destino.</> : <strong className="text-danger">São <Amount value={-plan.left} /> a mais do que há no mês.</strong>}
            </p>
          </>
        )}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel mark="limites" title="Com limite">
          {limited.length === 0 ? <Empty title="Nenhum limite ainda">Escolha ao lado uma categoria que costuma sair do controle e diga quanto ela pode custar por mês. A gente avisa quando chegar perto.</Empty> : (
            <>
              <BudgetList categories={categories} rows={limited} elapsed={current ? outlook.elapsed : undefined} daysLeft={outlook.daysLeft} />
              {current && <p className="mt-2 text-sm text-ink-2">O risco em cada barra é o dia de hoje no mês.</p>}
            </>
          )}
        </Panel>
        <div className="space-y-5">
          <Panel mark="categorias" title="Sem limite" aside={<NewCategory look="quiet" />}>
            <BudgetList categories={categories} rows={free} daysLeft={outlook.daysLeft} />
            {uncategorized > 0 && <p className="mt-2 border-t border-line pt-3 text-ink-2">Mais <Money value={uncategorized} className="text-ink" /> sem categoria. <a className="link" href={`/transacoes?categoria=sem${current ? "" : `&mes=${month}`}`}>Organizar</a></p>}
          </Panel>
          <Panel title="Receitas" aside={`em ${monthName(month, today)}`}><BudgetList categories={categories} rows={categories.filter((c) => c.kind === "income").map(row)} daysLeft={0} /></Panel>
        </div>
      </div>
    </>
  );
}
