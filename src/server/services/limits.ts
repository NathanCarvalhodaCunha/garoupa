import { eq } from "drizzle-orm";
import { UserError, type Ctx } from "../context";
import { category, goal, goalEntry, investment, investmentEntry, recurring, recurringSkip, transaction, wallet } from "../db/schema";
import { takeTurn, type Tx } from "./preferences";

/**
 * Quanto cabe na conta de cada pessoa. Dá para décadas de anotações, e impede que uma conta só encha o banco,
 * que é de todas, ou prenda o servidor calculando as telas dela.
 */
export const ROOM = {
  wallet: { table: wallet, most: 100, name: "contas" },
  category: { table: category, most: 200, name: "categorias" },
  recurring: { table: recurring, most: 200, name: "fixos" },
  recurringSkip: { table: recurringSkip, most: 50_000, name: "datas puladas" },
  transaction: { table: transaction, most: 50_000, name: "transações" },
  goal: { table: goal, most: 100, name: "metas" },
  goalEntry: { table: goalEntry, most: 10_000, name: "movimentos de metas" },
  investment: { table: investment, most: 200, name: "investimentos" },
  investmentEntry: { table: investmentEntry, most: 10_000, name: "movimentos de investimentos" },
} as const;
type Kept = keyof typeof ROOM;
type Owner = Pick<Ctx, "db" | "userId">;

/** "50.000 transações" */
export const describeRoom = (what: Kept): string => `${ROOM[what].most.toLocaleString("pt-BR")} ${ROOM[what].name}`;

/** Quantos ainda cabem. Rode dentro de uma transação do banco: a conta só vale enquanto a vez é de quem contou. */
export async function roomLeft({ db, userId }: Owner, what: Kept): Promise<number> {
  const { table, most } = ROOM[what];
  await takeTurn(db, userId);
  return Math.max(0, most - (await db.$count(table, eq(table.userId, userId))));
}

export async function ensureRoom(owner: Owner, what: Kept, adding: number): Promise<void> {
  if (adding === 0 || (await roomLeft(owner, what)) >= adding) return;
  throw new UserError(`O Garoupa guarda até ${describeRoom(what)} por pessoa, e isto passaria do limite. Exclua o que não usa mais e tente de novo.`);
}

/** Grava só se couber. Dois pedidos juntos passam um por vez, cada um contando o que o outro gravou. */
export const withRoom = <T>({ db, userId }: Owner, what: Kept, adding: number, save: (tx: Tx) => Promise<T>): Promise<T> =>
  db.transaction(async (tx) => {
    await ensureRoom({ db: tx, userId }, what, adding);
    return save(tx);
  });
