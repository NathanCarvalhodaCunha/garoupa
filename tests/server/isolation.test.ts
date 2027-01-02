import { randomBytes } from "node:crypto";
import { eq, getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { causeOf } from "@/server/db/errors";
import * as schema from "@/server/db/schema";
import { saveInvestment } from "@/server/services/investments";
import { getPreferences, resetData } from "@/server/services/preferences";
import { loadSample } from "@/server/services/sample";
import { listWallets } from "@/server/services/wallets";
import { newPerson, rowsOf, testDb, watched } from "./helpers";

describe("cada linha é de uma pessoa só", () => {
  it("o próprio banco recusa uma linha que aponta para dados de outro dono", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    const db = await testDb();
    await expect(
      db.insert(schema.transaction).values({
        userId: beto.ctx.userId, walletId: ana.checking, kind: "expense", description: "x", amount: 1, date: "2026-12-20", method: "pix",
      }),
    ).rejects.toThrow();

    // O investimento fixo aponta para um investimento da própria pessoa, e só ele aponta.
    const investmentId = await saveInvestment(ana.ctx, null, { name: "CDB", institution: null, kind: "cdb", indexer: "manual", rate: 0, maturity: null });
    const rule = { description: "x", amount: 1, method: "transfer", frequency: "monthly", startDate: "2026-12-20" } as const;
    await expect(db.insert(schema.recurring).values({ ...rule, userId: beto.ctx.userId, walletId: beto.checking, kind: "investment", investmentId })).rejects.toThrow();
    await expect(db.insert(schema.recurring).values({ ...rule, userId: ana.ctx.userId, walletId: ana.checking, kind: "investment" })).rejects.toThrow();
    await expect(db.insert(schema.recurring).values({ ...rule, userId: ana.ctx.userId, walletId: ana.checking, kind: "expense", investmentId })).rejects.toThrow();
  });
});

describe("quem chega ao banco por outra porta", () => {
  const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));

  it("toda tabela nasce trancada por linha, no código e no banco", async () => {
    const db = await testDb();
    const found = await db
      .select({ name: sql<string>`c.relname`, locked: sql<boolean>`c.relrowsecurity` })
      .from(sql`pg_class c join pg_namespace n on n.oid = c.relnamespace`)
      .where(sql`n.nspname = 'public' and c.relkind in ('r', 'p')`);
    expect(found.filter((table) => !table.locked)).toEqual([]);
    expect(found.map((table) => table.name).sort()).toEqual(tables.map(getTableName).sort());
  });

  it("não lê nem grava nenhuma linha, mesmo com permissão em todas as tabelas", async () => {
    const p = await newPerson();
    await loadSample(p.ctx);
    const db = await testDb();
    const role = sql.identifier(`visita_${randomBytes(6).toString("hex")}`);
    const seen: Record<string, number> = {};
    // O papel nasce e some aqui dentro: a gravação recusada, no fim, desfaz a transação inteira.
    const visit = db.transaction(async (tx) => {
      await tx.execute(sql`create role ${role}`);
      await tx.execute(sql`grant usage on schema public to ${role}`);
      await tx.execute(sql`grant all on all tables in schema public to ${role}`);
      expect(await tx.$count(schema.transaction)).toBeGreaterThan(0);
      await tx.execute(sql`set local role ${role}`);
      for (const table of tables) seen[getTableName(table)] = await tx.$count(table);
      expect((await tx.update(schema.wallet).set({ name: "Invadida" }).returning()).length).toBe(0);
      await tx.insert(schema.user).values({ id: "visita", name: "Visita", email: "visita@exemplo.com" });
    });
    const refused = await visit.then(() => null, causeOf);
    expect(String(refused)).toMatch(/row-level security/);
    expect(seen).toEqual(Object.fromEntries(tables.map((table) => [getTableName(table), 0])));
  });
});

describe("dados da conta", () => {
  it("excluir o usuário leva junto tudo o que é dele, e só dele", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    await loadSample(ana.ctx);
    await loadSample(beto.ctx);
    const others = await rowsOf(beto.ctx.userId);
    expect(Object.values(await rowsOf(ana.ctx.userId)).filter((rows) => rows.length > 0).length).toBeGreaterThan(8);
    const db = await testDb();
    await db.delete(schema.user).where(eq(schema.user.id, ana.ctx.userId));
    expect(Object.values(await rowsOf(ana.ctx.userId)).flat()).toEqual([]);
    expect(await rowsOf(beto.ctx.userId)).toEqual(others);
  });

  it("recomeçar do zero apaga os dados e deixa a conta pronta para usar", async () => {
    const p = await newPerson();
    await loadSample(p.ctx);
    expect(await getPreferences(p.ctx)).toMatchObject({ sample: true });
    await resetData(p.ctx);
    expect(await getPreferences(p.ctx)).toMatchObject({ sample: false, monthlyLimit: null });
    const left = await rowsOf(p.ctx.userId);
    expect(left).toMatchObject({ transaction: [], recurring: [], goal: [], investment: [] });
    expect(left.wallet).toHaveLength(2);
  });

  it("duas abas abertas no primeiro acesso não duplicam contas nem categorias", async () => {
    const db = await testDb();
    await db.insert(schema.user).values({ id: "duas-abas", name: "Duas Abas", email: "duas@exemplo.com" });
    const ctx = { db: watched(db, "duas-abas"), userId: "duas-abas", today: "2026-12-20" };
    await Promise.all([getPreferences(ctx), getPreferences(ctx), getPreferences(ctx)]);
    expect(await listWallets(ctx)).toHaveLength(2);
  });
});
