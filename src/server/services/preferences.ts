import { and, eq, ne, or, sql } from "drizzle-orm";
import { DEFAULT_CATEGORIES } from "../../domain/categories";
import type { Cents } from "../../domain/money";
import type { Note } from "../../domain/types";
import type { Ctx } from "../context";
import {
  category, goal, goalEntry, investment, investmentEntry, preferences, recurring, recurringSkip, transaction, wallet,
} from "../db/schema";

export interface Preferences {
  monthlyLimit: Cents | null;
  note: Note;
  onboarded: boolean;
  sample: boolean;
  tutorialSeen: boolean;
}

export type Tx = Parameters<Parameters<Ctx["db"]["transaction"]>[0]>[0];

/** Um pedido por vez para a mesma pessoa, até a transação do banco acabar. Vem antes de qualquer outra trava, para duas nunca se cruzarem. */
export async function takeTurn(db: Ctx["db"] | Tx, userId: string): Promise<void> {
  await db.select({ id: preferences.userId }).from(preferences).where(eq(preferences.userId, userId)).for("update");
}

async function createDefaults(tx: Tx, userId: string): Promise<void> {
  await tx.insert(category).values(
    DEFAULT_CATEGORIES.map(({ slug, name, kind, icon, color }) => ({ userId, slug, name, kind, icon, color })),
  );
  await tx.insert(wallet).values([
    { userId, name: "Conta principal", kind: "checking", color: "garoupa", createdAt: new Date() },
    { userId, name: "Carteira", kind: "cash", color: "onca", createdAt: new Date(Date.now() + 1) },
  ]);
}

/** Lê as preferências; no primeiro acesso, prepara categorias e contas. */
export async function getPreferences({ db, userId }: Pick<Ctx, "db" | "userId">): Promise<Preferences> {
  const pick = (row: typeof preferences.$inferSelect): Preferences => ({
    monthlyLimit: row.monthlyLimit, note: row.note, onboarded: row.onboarded, sample: row.sample, tutorialSeen: row.tutorialSeen,
  });
  const [row] = await db.select().from(preferences).where(eq(preferences.userId, userId));
  if (row) return pick(row);
  return db.transaction(async (tx) => {
    // Duas abas abrindo juntas: só quem conseguir inserir cria o resto.
    const [created] = await tx.insert(preferences).values({ userId }).onConflictDoNothing().returning();
    if (created) {
      await createDefaults(tx, userId);
      return pick(created);
    }
    const [existing] = await tx.select().from(preferences).where(eq(preferences.userId, userId));
    return pick(existing);
  });
}

export async function updatePreferences({ db, userId }: Ctx, values: Partial<Preferences>): Promise<void> {
  await db.update(preferences).set(values).where(eq(preferences.userId, userId));
}

/** Ainda não há nada da pessoa aqui, só as contas e categorias que vieram prontas. */
export async function isUntouched({ db, userId }: { db: Ctx["db"] | Tx; userId: string }): Promise<boolean> {
  // Uma por vez: dentro de uma transação todas usam a mesma conexão.
  for (const table of [transaction, recurring, goal, investment]) {
    const [found] = await db.select({ id: table.id }).from(table).where(eq(table.userId, userId)).limit(1);
    if (found) return false;
  }
  const [changed] = await db
    .select({ wallets: sql<number>`count(*)::int`, balance: sql<number>`count(*) filter (where ${or(ne(wallet.openingBalance, 0), eq(wallet.kind, "credit_card"))})::int` })
    .from(wallet)
    .where(eq(wallet.userId, userId));
  return changed.wallets <= 2 && changed.balance === 0;
}

export type FirstStep = "balance" | "fixed" | "entry";

/** O que ainda falta para o Painel ficar útil: dizer o saldo, cadastrar um fixo e anotar algo. */
export async function missingSteps({ db, userId }: Ctx): Promise<FirstStep[]> {
  const [balance, fixed, entry] = await Promise.all([
    db.select({ id: wallet.id }).from(wallet).where(and(eq(wallet.userId, userId), ne(wallet.openingBalance, 0))).limit(1),
    db.select({ id: recurring.id }).from(recurring).where(eq(recurring.userId, userId)).limit(1),
    db.select({ id: transaction.id }).from(transaction).where(eq(transaction.userId, userId)).limit(1),
  ]);
  const done = { balance, fixed, entry };
  return (["balance", "fixed", "entry"] as const).filter((step) => done[step].length === 0);
}

/** Apaga tudo, até as contas e categorias que vieram prontas. Quem chama põe outras no lugar. */
export async function wipe(tx: Tx, userId: string): Promise<void> {
  // Filhos antes dos pais, por causa das chaves estrangeiras.
  for (const table of [goalEntry, goal, investmentEntry, transaction, recurringSkip, recurring, investment, category, wallet]) {
    await tx.delete(table).where(eq(table.userId, userId));
  }
  await tx.update(preferences).set({ monthlyLimit: null, sample: false, onboarded: false }).where(eq(preferences.userId, userId));
}

export async function clearData(tx: Tx, userId: string): Promise<void> {
  await wipe(tx, userId);
  await createDefaults(tx, userId);
}

/** Apaga todos os dados financeiros e volta ao começo. O usuário e a senha continuam. */
export const resetData = ({ db, userId }: Ctx): Promise<void> =>
  db.transaction(async (tx) => {
    await takeTurn(tx, userId);
    await clearData(tx, userId);
  });

/** Marca o tutorial como visto. `clear` tira o exemplo; numa conta sem ele, não apaga nada. */
export async function finishTutorial(ctx: Ctx, clear: boolean): Promise<void> {
  if (clear && (await getPreferences(ctx)).sample) await resetData(ctx);
  await updatePreferences(ctx, { tutorialSeen: true });
}
