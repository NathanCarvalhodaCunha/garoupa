import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { ShareBars } from "@/components/charts/share-bars";
import { EntryList } from "@/components/entry/entry-list";
import { QuickEntry } from "@/components/entry/quick-entry";
import { MonthNav } from "@/components/month-nav";
import { Insights } from "@/components/panel/insights";
import { MonthSummary } from "@/components/panel/month-summary";
import { SampleNotice, Welcome } from "@/components/panel/welcome";
import { CategoryBadge, Empty, Money, PageSkeleton, Panel, WalletBadge } from "@/components/ui/basics";
import { addDays, dateIn, daysInMonth, formatDayMonth, lastDay, maxDate, monthName, monthOf, shiftMonth } from "@/domain/dates";
import { buildInsights } from "@/domain/insights";
import { tallyBy } from "@/domain/ledger";
import { sum } from "@/domain/money";
import { cumulativeSpending, monthOutlook } from "@/domain/outlook";
import { getBook, getCategories, getNames, getWallets, monthParam } from "@/server/page";
import { loadHistory, loadLedger, priceChanges, savedInMonth } from "@/server/services/ledger";
import { isUntouched, missingSteps } from "@/server/services/preferences";
import { leftBehind } from "@/server/services/transactions";
import { listInvoices } from "@/server/services/wallets";
import { getCtx, getPrefs } from "@/server/session";

export const metadata: Metadata = { title: "Painel" };

export default function Page({ searchParams }: PageProps<"/painel">) {
  return <Suspense fallback={<PageSkeleton />}><Painel searchParams={searchParams} /></Suspense>;
}

async function Painel({ searchParams }: Pick<PageProps<"/painel">, "searchParams">) {
  const ctx = await getCtx();
  const { today } = ctx;
  const month = monthParam((await searchParams).mes, today);
  const current = month === monthOf(today);
  const until = lastDay(month);
  // No fim do mês os vencimentos dos primeiros dias do próximo já importam.
  const horizon = maxDate(until, addDays(today, 10));

  const [prefs, book, names, wallets, categories, ledger, { whole: history, since }, saved, changes, late] = await Promise.all([
    getPrefs(), getBook(), getNames(), getWallets(), getCategories(),
    loadLedger(ctx, dateIn(month, 1), current ? horizon : until), loadHistory(ctx, month), savedInMonth(ctx, month), priceChanges(ctx, month),
    current ? leftBehind(ctx) : [],
  ]);
  const entries = ledger.filter((e) => e.date <= until);
  const outlook = monthOutlook({ month, today, entries: [...late, ...entries], history, since, limit: prefs.monthlyLimit, saved });

  const cards = wallets.filter((w) => w.card);
  const invoices = await Promise.all(cards.map(async (card) => {
    const list = await listInvoices(ctx, { id: card.id, cycle: card.card! });
    return { card, due: list.find((i) => i.left > 0) ?? null, list };
  }));

  const waiting = [...late, ...ledger]
    .filter((e) => e.status === "pending" && !(e.onCard && e.transactionId) && (!current || e.date <= addDays(today, 10)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const byCategory = tallyBy(entries, "expense", (e) => e.categoryId);
  const top = byCategory.length > 7 ? byCategory.slice(0, 6) : byCategory;
  const rest = byCategory.slice(top.length);
  const recent = entries.filter((e) => e.status === "done").slice(0, 6);
  const accounts = wallets.filter((w) => !w.card);
  const steps = prefs.sample || prefs.onboarded ? [] : await missingSteps(ctx);

  const insights = current
    ? buildInsights({
        today, outlook, entries, late, history, upcoming: waiting, priceChanges: changes,
        categories: new Map(categories.map((c) => [c.id, c])),
        invoices: invoices.flatMap(({ card, list }) => list.filter((i) => i.left > 0 || i.status === "open").map((i) => ({
          walletId: card.id, card: card.name, closesOn: i.period.closesOn, status: i.status, dueOn: i.period.dueOn, left: i.left,
          nextDueOn: list.find((next) => next.period.month === shiftMonth(i.period.month, 1))?.period.dueOn ?? i.period.dueOn,
        }))),
      }).slice(0, 4)
    : [];

  return (
    <>
      {prefs.sample ? <SampleNotice /> : steps.length > 0 && <Welcome steps={steps} untouched={steps.length === 3 && (await isUntouched(ctx))} />}
      <div className="mb-5 grid items-start gap-x-8 gap-y-4 lg:grid-cols-[auto_minmax(0,30rem)] lg:justify-between">
        <MonthNav heading month={month} today={today} path="/painel" />
        {current && <QuickEntry book={book} />}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        {/* Numa coluna só, os vencimentos vêm antes do gráfico. */}
        <div className="min-w-0 max-xl:contents xl:space-y-5">
          <MonthSummary outlook={outlook} note={prefs.note} today={today} />
          <div className="min-w-0 max-xl:order-1"><PaceChart month={month} today={today} entries={entries} history={history} /></div>
        </div>
        <div className="min-w-0 space-y-5">
          <Panel mark="vencimentos" title={current ? "Próximos vencimentos" : "Pendentes"} aside={<Link href="/fixos" className="link">Fixos</Link>}>
            {waiting.length === 0 ? <p className="py-2 text-ink-2">{current ? "Nada vence nos próximos 10 dias." : "Nada pendente neste mês."}</p> : <EntryList entries={waiting.slice(0, 7)} names={names} today={today} showDate />}
            {waiting.length > 7 && <Link href={`/transacoes?situacao=pendentes${current ? "" : `&mes=${month}`}`} className="link tap mt-2 inline-block text-sm">Ver todos</Link>}
          </Panel>

          {insights.length > 0 && <Panel mark="avisos" title="Vale olhar"><Insights insights={insights} /></Panel>}

          <Panel title="Contas" aside={<Link href="/contas" className="link">Ver todas</Link>}>
            <ul className="divide-y divide-line">
              {accounts.map((w) => (
                <li key={w.id}><Link href={`/contas/${w.id}`} className="flex items-center gap-3 rounded-control py-2.5"><WalletBadge wallet={w} /><span className="name min-w-0 flex-1 font-semibold">{w.name}</span><Money value={w.balance} className={w.balance < 0 ? "text-danger" : ""} /></Link></li>
              ))}
              {invoices.map(({ card, due }) => (
                <li key={card.id}>
                  <Link href={`/contas/${card.id}`} className="flex items-center gap-3 rounded-control py-2.5">
                    <WalletBadge wallet={card} />
                    <span className="min-w-0 flex-1"><span className="name font-semibold">{card.name}</span><span className="block text-sm text-ink-2">{due ? `${due.period.dueOn < today ? "venceu" : "vence"} em ${formatDayMonth(due.period.dueOn)}` : "sem fatura em aberto"}</span></span>
                    {due && <Money value={due.left} />}
                  </Link>
                </li>
              ))}
            </ul>
            {accounts.length > 1 && <p className="mt-1 flex justify-between border-t border-line-strong pt-2.5 font-semibold"><span>Saldo nas contas</span><Money value={sum(accounts.map((w) => w.balance))} /></p>}
          </Panel>
        </div>
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Para onde foi" aside={<Link href="/orcamento" className="link">Orçamento</Link>}>
          {byCategory.length === 0 ? <Empty title={`Nenhum gasto em ${monthName(month, today)}`}>Assim que você anotar o primeiro, as categorias aparecem aqui.</Empty> : (
            <ShareBars
              total={sum(byCategory.map((c) => c.total))}
              items={[
                ...top.map((c) => {
                  const category = c.key ? names.categories[c.key] : null;
                  return {
                    key: c.key ?? "sem", name: category?.name ?? "Sem categoria", value: c.total, note: category?.color ?? ("lobo-guara" as const),
                    icon: <CategoryBadge category={category} />, href: `/transacoes?categoria=${c.key ?? "sem"}${current ? "" : `&mes=${month}`}`,
                  };
                }),
                // Sem esta linha, as porcentagens não fechariam em 100%.
                ...(rest.length ? [{ key: "outras", name: `Outras ${rest.length}`, value: sum(rest.map((c) => c.total)), note: "lobo-guara" as const, icon: <CategoryBadge category={null} /> }] : []),
              ]}
            />
          )}
        </Panel>
        <Panel title="Últimas transações" aside={<Link href={current ? "/transacoes" : `/transacoes?mes=${month}`} className="link">Ver todas</Link>}>
          {recent.length === 0 ? <p className="py-2 text-ink-2">Nada anotado ainda neste mês.</p> : <EntryList entries={recent} names={names} today={today} showDate />}
        </Panel>
      </div>
    </>
  );
}

function PaceChart({ month, today, entries, history }: { month: string; today: string; entries: Parameters<typeof cumulativeSpending>[0]; history: Parameters<typeof cumulativeSpending>[0] }) {
  const length = daysInMonth(month);
  const now = cumulativeSpending(entries, month, today);
  const past = [1, 2, 3].map((n) => shiftMonth(month, -n)).filter((m) => history.some((e) => monthOf(e.date) === m)).map((m) => cumulativeSpending(history, m, lastDay(m)));
  if (now.length === 0 || (now.at(-1) === 0 && past.length === 0)) return null;
  // Meses mais curtos repetem o último dia, para a média não cair no dia 31.
  const usual = past.length ? Array.from({ length }, (_, i) => Math.round(sum(past.map((p) => p[Math.min(i, p.length - 1)])) / past.length)) : null;
  const name = monthName(month, today);
  return (
    <Panel mark="ritmo" title="Ritmo dos gastos" aside="soma dia a dia">
      <LineChart
        label={`Gasto acumulado em ${name}`} tableHead="Dia"
        titles={Array.from({ length }, (_, i) => `Dia ${i + 1}`)}
        xLabels={[1, 8, 15, 22, length].map((d) => ({ index: d - 1, text: String(d) }))}
        series={[
          { name: name[0].toUpperCase() + name.slice(1), ink: "garoupa", area: true, values: Array.from({ length }, (_, i) => now[i] ?? null) },
          ...(usual ? [{ name: past.length > 1 ? `Média dos ${past.length} meses antes` : "Mês anterior", ink: "ink" as const, dashed: true, values: usual }] : []),
        ]}
      />
    </Panel>
  );
}
