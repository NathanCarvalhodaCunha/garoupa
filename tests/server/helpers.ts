import { randomBytes } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { eq, getTableName, is } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgTable } from "drizzle-orm/pg-core";
import { drizzle as drizzleLocal } from "drizzle-orm/pglite";
import { Client, Pool } from "pg";
import { afterAll, afterEach, expect } from "vitest";
import type { Ctx } from "@/server/context";
import { createMemoryDb, migratePostgres, type Db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { listCategories } from "@/server/services/categories";
import { getPreferences } from "@/server/services/preferences";
import type { TransactionInput } from "@/server/services/transactions";
import { listWallets, saveWallet } from "@/server/services/wallets";

let shared: Promise<Db> | undefined;
/**
 * Um banco por arquivo de teste; cada teste usa pessoas novas. Normalmente é o
 * embutido, na memória. Com TEST_DATABASE_URL, os mesmos testes rodam num PostgreSQL.
 */
export const testDb = () => (shared ??= process.env.TEST_DATABASE_URL ? createPostgresDb(process.env.TEST_DATABASE_URL) : createMemoryDb());

let cleanUp: (() => Promise<void>) | undefined;
afterAll(() => cleanUp?.());

async function createPostgresDb(server: string): Promise<Db> {
  const name = `garoupa_teste_${randomBytes(6).toString("hex")}`;
  const admin = async (command: string) => {
    const client = new Client({ connectionString: server });
    await client.connect();
    await client.query(command);
    await client.end();
  };
  await admin(`create database ${name}`);
  const url = Object.assign(new URL(server), { pathname: `/${name}` }).href;
  await migratePostgres(url);
  const pool = new Pool({ connectionString: url, max: 5 });
  cleanUp = async () => {
    await pool.end();
    await admin(`drop database ${name}`);
  };
  return drizzle(pool, { schema }) as unknown as Db;
}

/** Todas as tabelas com dono: se nascer uma nova, ela entra nos testes sozinha. */
const owned = (Object.values(schema) as unknown[]).filter((t): t is typeof schema.wallet => is(t, PgTable) && "userId" in t);

/** Tudo o que o banco guarda de uma pessoa, tabela por tabela. */
export async function rowsOf(userId: string): Promise<Record<string, string[]>> {
  const db = await testDb();
  const rows: Record<string, string[]> = {};
  for (const table of owned) rows[getTableName(table)] = (await db.select().from(table).where(eq(table.userId, userId))).map((row) => JSON.stringify(row)).sort();
  return rows;
}

/** Em cada tabela com dono por onde passa, o comando se prende a esta pessoa? */
function keepsToOwner(query: string, params: unknown[], userId: string): boolean {
  const count = (pattern: string) => query.match(new RegExp(pattern, "g"))?.length ?? 0;
  const filtered = params.some((value, i) => value === userId && count(`"user_id" = \\$${i + 1}(?!\\d)`) > 0);
  return owned.map(getTableName).every((table) => {
    if (query.startsWith(`insert into "${table}"`)) return params.filter((value) => value === userId).length >= query.split("), (").length;
    const uses = count(`(from|join|update) "${table}"`);
    return uses === 0 || (filtered && uses <= count(`"${table}"\\."user_id" = `) + count(`= "${table}"\\."user_id"`));
  });
}

const ownerless: string[] = [];
afterEach(() => expect(ownerless.splice(0), "comandos que não se prendem à pessoa logada").toEqual([]));

/**
 * O banco como os serviços o recebem nos testes. Um comando que passa por uma tabela com dono sem
 * filtrar pela pessoa derruba o teste, mesmo que outra consulta já tenha conferido o dono antes.
 */
export function watched(db: Db, userId: string): Db {
  const { $client } = db as unknown as { $client: Pool & PGlite };
  const logger = {
    logQuery(query: string, params: unknown[]) {
      if (!keepsToOwner(query, params, userId)) ownerless.push(query);
    },
  };
  return (process.env.TEST_DATABASE_URL ? drizzle($client, { schema, logger }) : drizzleLocal($client, { schema, logger })) as unknown as Db;
}

let count = 0;

export async function newPerson(today = "2026-12-20") {
  const db = await testDb();
  const userId = `pessoa-${++count}`;
  await db.insert(schema.user).values({ id: userId, name: `Pessoa ${count}`, email: `pessoa${count}@exemplo.com` });
  const ctx: Ctx = { db: watched(db, userId), userId, today };
  await getPreferences(ctx);
  const [checking, cash] = await listWallets(ctx);
  const categories = new Map((await listCategories(ctx)).map((c) => [c.slug, c.id]));
  return {
    ctx,
    checking: checking.id,
    cash: cash.id,
    category: (slug: string) => categories.get(slug)!,
    at: (date: string): Ctx => ({ ...ctx, today: date }),
    balance: async (walletId: string, on = today) =>
      (await listWallets({ ...ctx, today: on }, { archived: true })).find((w) => w.id === walletId)!.balance,
    card: () =>
      saveWallet(ctx, null, {
        name: "Cartão", kind: "credit_card", color: "garca", balance: null, creditLimit: 500_000, closingDay: 27, dueDay: 5,
      }),
    entry: (walletId: string, changes: Partial<TransactionInput> = {}): TransactionInput => ({
      kind: "expense", description: "Compra", amount: 10_000, date: today, walletId, categoryId: null, method: "pix",
      paid: true, installments: 1, invoiceMonth: null, notes: null, ...changes,
    }),
  };
}
