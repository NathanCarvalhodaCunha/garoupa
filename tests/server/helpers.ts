import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client, Pool } from "pg";
import { afterAll } from "vitest";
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

let count = 0;

export async function newPerson(today = "2026-12-20") {
  const db = await testDb();
  const userId = `pessoa-${++count}`;
  await db.insert(schema.user).values({ id: userId, name: `Pessoa ${count}`, email: `pessoa${count}@exemplo.com` });
  const ctx: Ctx = { db, userId, today };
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
