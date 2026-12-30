import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalCard, NewGoal } from "@/components/goals/goals";
import { Amount, Money, PageHeader, PageSkeleton, Panel } from "@/components/ui/basics";
import { monthOf } from "@/domain/dates";
import { tally } from "@/domain/ledger";
import { sum } from "@/domain/money";
import { normalize } from "@/domain/text";
import { getWallets } from "@/server/page";
import { listGoals } from "@/server/services/goals";
import { listInvestments } from "@/server/services/investments";
import { loadHistory } from "@/server/services/ledger";
import { getCtx } from "@/server/session";

export const metadata: Metadata = { title: "Metas" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

const IDEAS = [
  { name: "Viagem", color: "arara" },
  { name: "Trocar de celular", color: "garca" },
  { name: "Entrada do apartamento", color: "tartaruga" },
] as const;

async function Content() {
  const ctx = await getCtx();
  const { today } = ctx;
  const [goals, { positions }, wallets, { whole: history }] = await Promise.all([listGoals(ctx), listInvestments(ctx), getWallets(), loadHistory(ctx, monthOf(today))]);
  const investments = positions.map(({ id, name }) => ({ id, name }));
  const cash = sum(wallets.filter((w) => !w.card).map((w) => w.balance));
  const apart = sum(goals.filter((g) => !g.investmentId).map((g) => g.plan.saved));
  const months = new Set(history.map((e) => monthOf(e.date))).size;
  const usual = months > 0 ? Math.round(tally(history, "expense").total / months) : 0;
  const reserve = Math.ceil((usual * 6) / 100_000) * 100_000;
  const hasReserve = goals.some((g) => /reserva|emergencia/.test(normalize(g.name)));
  const suggestion = !hasReserve && reserve > 0 && (
    <Panel className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 max-w-[60ch]">
        <h2 className="text-lg">Reserva de emergência</h2>
        <p className="mt-1 text-ink-2">Seus gastos têm ficado em <Amount value={usual} whole /> por mês. Seis meses disso, arredondando para cima, dão <Amount value={reserve} whole />: é o colchão para um imprevisto ou uma demissão.</p>
      </div>
      <NewGoal investments={investments} today={today} look="quiet" label="Criar essa meta" draft={{ name: "Reserva de emergência", target: reserve, color: "beija-flor" }} />
    </Panel>
  );

  if (goals.length === 0) {
    return (
      <>
        <PageHeader mark="nova-meta" title="Metas" lead="Cada meta é um círculo que ganha cor conforme você guarda."><NewGoal investments={investments} today={today} /></PageHeader>
        <div className="space-y-5">
          {suggestion}
          <Panel mark="metas" title="Ou comece por uma destas">
            <div className="flex flex-wrap gap-2">{IDEAS.map((idea) => <NewGoal key={idea.name} investments={investments} today={today} look="quiet" label={idea.name} draft={idea} />)}</div>
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader mark="nova-meta" title="Metas"><NewGoal investments={investments} today={today} /></PageHeader>
      <p className="mb-6 max-w-[70ch] text-ink-2">
        Guardado em metas: <Money value={sum(goals.map((g) => g.plan.saved))} className="text-ink" />.
        {apart > 0 && (apart > cash
          ? <> <strong className="text-danger">Você separou <Amount value={apart} />, mas suas contas somam <Amount value={cash} />.</strong></>
          : <> Dos <Money value={cash} className="text-ink" /> das suas contas, <Money value={apart} className="text-ink" /> já têm destino.</>)}
      </p>
      <div data-tutorial="metas" className="grid gap-5 rounded-panel md:grid-cols-2">
        {goals.map((goal) => <GoalCard key={goal.id} goal={goal} investments={investments} today={today} />)}
      </div>
      {suggestion && <div className="mt-5">{suggestion}</div>}
    </>
  );
}
