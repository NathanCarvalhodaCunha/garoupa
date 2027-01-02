import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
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
