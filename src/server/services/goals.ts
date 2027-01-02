import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { planGoal, type FixedDeposits, type GoalPlan } from "../../domain/goals";
import type { IsoDate } from "../../domain/dates";
import { formatMoney, sum, type Cents } from "../../domain/money";
import type { Note } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { goal, goalEntry, investment } from "../db/schema";
import { listInvestments } from "./investments";
import { withRoom } from "./limits";
import { comingDeposits } from "./recurring";

export interface GoalView {
  id: string;
  name: string;
  color: Note;
  deadline: IsoDate | null;
  investmentId: string | null;
  investmentName: string | null;
  plan: GoalPlan;
  entries: Array<{ id: string; amount: Cents; date: IsoDate }>;
}

export async function listGoals(ctx: Ctx): Promise<GoalView[]> {
  const { db, userId, today } = ctx;
  const [goals, entries] = await Promise.all([
    db.select().from(goal).where(and(eq(goal.userId, userId), isNull(goal.archivedAt))).orderBy(asc(goal.createdAt)),
    db.select().from(goalEntry).where(eq(goalEntry.userId, userId)).orderBy(desc(goalEntry.date), desc(goalEntry.createdAt)),
  ]);
  const [linked, fixed] = goals.some((g) => g.investmentId)
    ? await Promise.all([listInvestments(ctx).then((list) => list.positions), comingDeposits(ctx)])
    : [[], new Map<string, FixedDeposits>()];

  return goals.map((g) => {
    const source = linked.find((p) => p.id === g.investmentId);
    const own = entries.filter((e) => e.goalId === g.id).map(({ id, amount, date }) => ({ id, amount, date }));
    let history: Array<{ amount: Cents; date: IsoDate }> = own;
    if (source) {
      // Meta ligada a investimento: vale o que ele vale hoje, rendimento incluído.
      const moved = source.entries
        .filter((e) => e.kind !== "valuation")
        .map((e) => ({ amount: e.kind === "deposit" ? e.amount : -e.amount, date: e.date }));
      const growth = source.position.net - moved.reduce((total, e) => total + e.amount, 0);
      history = growth !== 0 ? [...moved, { amount: growth, date: today }] : moved;
    }
    return {
      id: g.id,
      name: g.name,
      color: g.color,
      deadline: g.deadline,
      investmentId: g.investmentId,
      investmentName: source?.name ?? null,
      plan: planGoal({ target: g.target, deadline: g.deadline, entries: history, fixed: source && fixed.get(source.id), today }),
      entries: own,
    };
  });
}

export interface GoalInput {
  name: string;
  target: Cents;
  deadline: IsoDate | null;
  color: Note;
  investmentId: string | null;
}

export async function saveGoal({ db, userId }: Ctx, id: string | null, input: GoalInput): Promise<string> {
  if (input.investmentId) {
    const [row] = await db
      .select({ id: investment.id })
      .from(investment)
      .where(and(eq(investment.userId, userId), eq(investment.id, input.investmentId)));
    if (!row) throw new UserError("Escolha um investimento da lista.", "investmentId");
  }
  if (id) {
    const updated = await db.update(goal).set(input).where(and(eq(goal.userId, userId), eq(goal.id, id))).returning({ id: goal.id });
    if (!updated.length) throw new UserError("Essa meta não existe mais.");
    return id;
  }
  const [row] = await withRoom({ db, userId }, "goal", 1, (tx) => tx.insert(goal).values({ ...input, userId }).returning({ id: goal.id }));
  return row.id;
}

export async function deleteGoal({ db, userId }: Ctx, id: string): Promise<void> {
  await db.delete(goal).where(and(eq(goal.userId, userId), eq(goal.id, id)));
}

/** Guarda (positivo) ou retira (negativo) dinheiro da meta. */
export async function addGoalEntry({ db, userId }: Ctx, goalId: string, amount: Cents, date: IsoDate): Promise<string> {
  return withRoom({ db, userId }, "goalEntry", 1, async (tx) => {
    // A trava faz duas retiradas ao mesmo tempo passarem uma por vez, cada uma vendo o saldo certo.
    const [target] = await tx.select({ investmentId: goal.investmentId }).from(goal).where(and(eq(goal.id, goalId), eq(goal.userId, userId))).for("update");
    if (!target) throw new UserError("Essa meta não existe mais.");
    if (target.investmentId) throw new UserError("Essa meta acompanha um investimento. Registre o aporte nele.");
    if (amount < 0) {
      const saved = sum((await tx.select({ amount: goalEntry.amount }).from(goalEntry).where(and(eq(goalEntry.userId, userId), eq(goalEntry.goalId, goalId)))).map((e) => e.amount));
      if (saved + amount < 0) throw new UserError(`Dá para retirar no máximo ${formatMoney(saved)}.`, "amount");
    }
    const [row] = await tx.insert(goalEntry).values({ userId, goalId, amount, date }).returning({ id: goalEntry.id });
    return row.id;
  });
}

export async function deleteGoalEntry({ db, userId }: Ctx, id: string): Promise<void> {
  await db.delete(goalEntry).where(and(eq(goalEntry.userId, userId), eq(goalEntry.id, id)));
}
