import { eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { INDEXERS, INVESTMENT_KINDS } from "../../domain/investments";
import { FREQUENCIES } from "../../domain/recurrence";
import { FIXED_KINDS, METHODS, NOTES, WALLET_KINDS } from "../../domain/types";
import { UserError, type Ctx } from "../context";
import { inBatches } from "../db/batches";
import { causeOf } from "../db/errors";
import { category, goal, goalEntry, investment, investmentEntry, preferences, recurring, recurringSkip, transaction, wallet } from "../db/schema";
import { amount, date, id, signedAmount, snapshot } from "../schemas";
import { registerDue } from "./ledger";
import { describeRoom, ROOM } from "./limits";
import { isUntouched, takeTurn, wipe, type Tx } from "./preferences";

/**
 * Versão do arquivo que `exportJson` escreve. Sobe quando a cópia ganha algo que um Garoupa
 * mais antigo não saberia ler. As cópias de versões anteriores continuam servindo aqui.
 */
export const BACKUP_FORMAT = 2;

const moment = z.iso.datetime().transform((value) => new Date(value));
const label = (max: number) => z.string().min(1).max(max);
const kind = z.enum(["income", "expense"]);
const color = z.enum(NOTES);
const method = z.enum(METHODS);
const day = z.int().min(1).max(31).nullable();
const listOf = <T extends z.ZodType>(what: keyof typeof ROOM, item: T) => z.array(item).max(ROOM[what].most, `Esta cópia tem mais do que cabe numa conta: até ${describeRoom(what)}. Nada foi trazido.`);
// Coluna que não se conhece faz recusar o arquivo: melhor do que perder um dado sem avisar.
const rows = <T extends z.ZodRawShape>(what: keyof typeof ROOM, shape: T) => listOf(what, z.strictObject({ id, createdAt: moment, ...shape }));

const backup = z.strictObject({
  app: z.literal("Garoupa"),
  formato: z.int().min(1).max(BACKUP_FORMAT),
  valores: z.string(),
  preferencias: z.strictObject({ monthlyLimit: amount.nullable(), note: color, onboarded: z.boolean(), sample: z.boolean(), createdAt: moment }).nullable(),
  contas: rows("wallet", {
    name: label(60), kind: z.enum(WALLET_KINDS), color, openingBalance: z.int(), creditLimit: amount.nullable(), closingDay: day, dueDay: day, archivedAt: moment.nullable(),
  }),
  categorias: rows("category", { name: label(60), kind, icon: z.string().max(20), color, slug: z.string().max(40).nullable(), budget: amount.nullable(), archivedAt: moment.nullable() }),
  fixos: rows("recurring", {
    kind: z.enum(FIXED_KINDS), description: label(200), amount, walletId: id, categoryId: id.nullable(), method, frequency: z.enum(FREQUENCIES),
    startDate: date, endDate: date.nullable(), autopay: z.boolean(), paused: z.boolean(),
    // Chegou no formato 2.
    investmentId: id.nullable().default(null),
  }),
  fixosPulados: listOf("recurringSkip", z.strictObject({ recurringId: id, occurrenceDate: date })),
  transacoes: listOf("transaction", snapshot.omit({ userId: true }).strict()),
  metas: rows("goal", { name: label(60), target: amount, deadline: date.nullable(), color, investmentId: id.nullable(), archivedAt: moment.nullable() }),
  movimentosDasMetas: rows("goalEntry", { goalId: id, amount: signedAmount, date }),
  investimentos: rows("investment", {
    name: label(80), institution: z.string().max(60).nullable(), kind: z.enum(INVESTMENT_KINDS), indexer: z.enum(INDEXERS),
    rate: z.number().min(-50).max(1000), maturity: date.nullable(), archivedAt: moment.nullable(),
  }),
  movimentosDosInvestimentos: rows("investmentEntry", {
    investmentId: id, kind: z.enum(["deposit", "withdrawal", "valuation"]), amount: z.int().min(0), date, walletId: id.nullable(),
    // Chegaram no formato 2.
    recurringId: id.nullable().default(null), occurrenceDate: date.nullable().default(null),
  }),
});

const damaged = (where?: string) => new UserError(`Esta cópia está incompleta ou foi alterada${where ? ` (em ${where})` : ""}. Nada foi trazido.`);

function read(text: string): z.output<typeof backup> {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    // Cai no aviso abaixo, junto com os arquivos de outro tipo.
  }
  const head = z.object({ app: z.literal("Garoupa"), formato: z.number() }).safeParse(raw);
  if (!head.success) throw new UserError("Este arquivo não é uma cópia completa do Garoupa. Escolha o arquivo .json baixado em Ajustes.");
  if (head.data.formato > BACKUP_FORMAT) throw new UserError("Esta cópia veio de uma versão mais nova do Garoupa. Atualize este aqui antes de trazê-la.");
  const parsed = backup.safeParse(raw);
  if (!parsed.success) {
    const [{ code, path, message }] = parsed.error.issues;
    // Lista comprida demais não é defeito do arquivo, e a pessoa precisa saber qual é.
    throw code === "too_big" && path.length === 1 ? new UserError(message) : damaged(path.join("."));
  }
  return parsed.data;
}

/** Troca cada identificador do arquivo por um novo. O que aponta para fora do arquivo é recusado. */
function renamer(items: Array<{ id: string }>, where: string) {
  const fresh = new Map(items.map((item) => [item.id, crypto.randomUUID()]));
  if (fresh.size !== items.length) throw damaged(where);
  const rename = (old: string): string => {
    const found = fresh.get(old);
    if (!found) throw damaged(where);
    return found;
  };
  return Object.assign(rename, { maybe: (old: string | null) => (old === null ? null : rename(old)) });
}

async function insertAll<T extends PgTable>(tx: Tx, table: T, values: Array<T["$inferInsert"]>): Promise<void> {
  for (const part of inBatches(values)) await tx.insert(table).values(part as never);
}

/** Classes de erro do PostgreSQL: 22 é dado inválido e 23 é regra da tabela quebrada. */
function brokeARule(error: unknown): boolean {
  const cause = causeOf(error);
  return typeof cause === "object" && cause !== null && "code" in cause && /^2[23]/.test(String(cause.code));
}

export interface Restored {
  transactions: number;
  wallets: number;
}

/**
 * Traz de volta uma cópia completa, desta ou de outra instalação. Só entra numa conta
 * vazia e vale tudo ou nada: se algo não fecha, a conta fica como estava.
 */
export async function restoreBackup(ctx: Ctx, text: string): Promise<Restored> {
  const { db, userId } = ctx;
  const copy = read(text);
  const walletOf = renamer(copy.contas, "contas");
  const categoryOf = renamer(copy.categorias, "categorias");
  const ruleOf = renamer(copy.fixos, "fixos");
  const entryOf = renamer(copy.transacoes, "transacoes");
  const goalOf = renamer(copy.metas, "metas");
  const investmentOf = renamer(copy.investimentos, "investimentos");
  const planOf = renamer([...new Set(copy.transacoes.flatMap((t) => t.installmentGroup ?? []))].map((group) => ({ id: group })), "transacoes");

  try {
    await db.transaction(async (tx) => {
      // Dois envios juntos não se misturam.
      await takeTurn(tx, userId);
      if (!(await isUntouched({ db: tx, userId }))) {
        throw new UserError("Esta conta já tem coisas anotadas, e a cópia tomaria o lugar delas. Apague os dados daqui antes, ou use uma conta nova.");
      }
      await wipe(tx, userId);
      if (copy.preferencias) {
        const { monthlyLimit, note, onboarded, sample } = copy.preferencias;
        await tx.update(preferences).set({ monthlyLimit, note, onboarded, sample }).where(eq(preferences.userId, userId));
      }
      // Pais antes dos filhos, por causa das chaves estrangeiras.
      await insertAll(tx, wallet, copy.contas.map((w) => ({ ...w, userId, id: walletOf(w.id) })));
      await insertAll(tx, category, copy.categorias.map((c) => ({ ...c, userId, id: categoryOf(c.id) })));
      await insertAll(tx, investment, copy.investimentos.map((i) => ({ ...i, userId, id: investmentOf(i.id) })));
      await insertAll(tx, recurring, copy.fixos.map((r) => ({
        ...r, userId, id: ruleOf(r.id), walletId: walletOf(r.walletId), categoryId: categoryOf.maybe(r.categoryId), investmentId: investmentOf.maybe(r.investmentId),
      })));
      await insertAll(tx, recurringSkip, copy.fixosPulados.map((s) => ({ ...s, userId, recurringId: ruleOf(s.recurringId) })));
      await insertAll(tx, transaction, copy.transacoes.map((t) => ({
        ...t, userId, id: entryOf(t.id), walletId: walletOf(t.walletId), toWalletId: walletOf.maybe(t.toWalletId), categoryId: categoryOf.maybe(t.categoryId),
        recurringId: ruleOf.maybe(t.recurringId), installmentGroup: planOf.maybe(t.installmentGroup),
      })));
      await insertAll(tx, investmentEntry, copy.movimentosDosInvestimentos.map((e) => ({
        ...e, userId, id: crypto.randomUUID(), investmentId: investmentOf(e.investmentId), walletId: walletOf.maybe(e.walletId), recurringId: ruleOf.maybe(e.recurringId),
      })));
      await insertAll(tx, goal, copy.metas.map((g) => ({ ...g, userId, id: goalOf(g.id), investmentId: investmentOf.maybe(g.investmentId) })));
      await insertAll(tx, goalEntry, copy.movimentosDasMetas.map((e) => ({ ...e, userId, id: crypto.randomUUID(), goalId: goalOf(e.goalId) })));
    });
  } catch (error) {
    throw brokeARule(error) ? damaged() : error;
  }
  // O débito automático que venceu depois da cópia entra agora, como se ela nunca tivesse saído daqui.
  await registerDue(ctx);
  return { transactions: copy.transacoes.length, wallets: copy.contas.length };
}
