import type { Metadata } from "next";
import { Suspense } from "react";
import { Entries, MOST_ROWS } from "@/components/entry/entries";
import { Filters, type FilterValues } from "@/components/entry/filters";
import { SettleAll } from "@/components/entry/settle-all";
import { MonthNav } from "@/components/month-nav";
import { Empty, Money, PageHeader, PageSkeleton } from "@/components/ui/basics";
import { firstDay, lastDay, monthName, monthOf } from "@/domain/dates";
import { tally } from "@/domain/ledger";
import { plural } from "@/domain/text";
import type { LedgerEntry } from "@/domain/types";
import { getCategories, getNames, getWallets, monthParam, one } from "@/server/page";
import { loadMonth } from "@/server/services/ledger";
import { listPending, listTransfers, searchTransactions } from "@/server/services/transactions";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Transações" };

export default function Page({ searchParams }: PageProps<"/transacoes">) {
  return <Suspense fallback={<PageSkeleton />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }: Pick<PageProps<"/transacoes">, "searchParams">) {
  const ctx = await getCtx();
  const { today } = ctx;
  const params = await searchParams;
  const month = monthParam(params.mes, today);
  const values: FilterValues = {
    busca: one(params.busca)?.trim().slice(0, 100) || undefined, tipo: one(params.tipo), categoria: one(params.categoria), conta: one(params.conta),
    situacao: one(params.situacao) === "pendentes" ? "pendentes" : undefined, mes: month === monthOf(today) ? undefined : month,
  };
  const { busca, tipo, categoria, conta } = values;
  // Sem mês escolhido, "pendentes" traz também o que ficou para trás.
  const backlog = !busca && values.situacao === "pendentes" && !values.mes;
  const wantTransfers = !values.situacao && !categoria && (!tipo || tipo === "transferencias");

  const [names, categories, wallets, found, transfers] = await Promise.all([
    getNames(), getCategories(), getWallets(),
    tipo === "transferencias" ? [] : busca ? searchTransactions(ctx, busca) : backlog ? listPending(ctx, lastDay(month)) : loadMonth(ctx, month),
    wantTransfers ? listTransfers(ctx, { walletId: conta, ...(busca ? { text: busca } : { from: firstDay(month), to: lastDay(month) }) }) : [],
  ]);
  const kind = tipo === "receitas" ? "income" : "expense";
  // "A pagar", no círculo do mês, abre os gastos pendentes: o investimento que falta confirmar também vai sair da conta.
  const leaving = (e: LedgerEntry) => kind === "expense" && values.situacao === "pendentes" && e.kind === "investment";
  const entries = found.filter((e) =>
    (!tipo || e.kind === kind || leaving(e)) &&
    (!categoria || (categoria === "sem" ? e.categoryId === null && e.kind !== "investment" : e.categoryId === categoria)) &&
    (!conta || e.walletId === conta) &&
    (!values.situacao || (e.status === "pending" && !(e.onCard && e.transactionId))),
  );
  const income = tally(entries, "income").total;
  const expense = tally(entries, "expense").total;
  const invested = tally(entries, "investment").total;
  const count = entries.length + transfers.length;
  const late = backlog ? entries.slice(0, MOST_ROWS).filter((e) => e.date <= today).map((e) => e.key) : [];
  const filtered = Boolean(busca || tipo || categoria || conta || values.situacao);

  return (
    <>
      <PageHeader title="Transações">
        {busca ? <p className="text-ink-2">Resultado em todos os meses</p> : backlog ? <p className="text-ink-2">Tudo que falta confirmar até o fim de {monthName(month)}</p> : <MonthNav month={month} today={today} path="/transacoes" params={{ ...values, mes: undefined }} />}
      </PageHeader>
      <Filters values={values} categories={categories} wallets={wallets}>
        {count === 0 ? (
          filtered ? <Empty title="Nada com esses filtros">{busca ? "Tente outra palavra ou menos letras." : backlog ? "Nenhuma conta esperando confirmação." : "Mude o mês ou limpe os filtros para ver mais."}</Empty>
            : <Empty title={`Nada em ${monthName(month, today)}`}>Use “Nova transação” para anotar um gasto, uma receita ou uma transferência.</Empty>
        ) : (
          <div className="rounded-panel bg-surface px-4 py-4 sm:px-5">
            <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-ink-2">
              <span>{plural(count, "lançamento", "lançamentos")}{busca && (found.length >= 200 || transfers.length >= 200) && " (os mais recentes)"}</span>
              {expense > 0 && <span>Gastos <Money value={expense} className="text-ink" /></span>}
              {income > 0 && <span>Receitas <Money value={income} className="text-ink" /></span>}
              {invested > 0 && <span>Investimentos <Money value={invested} className="text-ink" /></span>}
              {expense > 0 && income > 0 && <span>Diferença <Money value={income - expense} sign className="text-ink" /></span>}
              {late.length > 1 && <span className="ml-auto"><SettleAll keys={late} /></span>}
            </div>
            <Entries entries={entries} transfers={transfers} names={names} today={today} oldestFirst={backlog} />
          </div>
        )}
      </Filters>
    </>
  );
}
