import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { exportJson } from "@/server/services/export";
import { finishTutorial, getPreferences, isUntouched, missingSteps, resetData } from "@/server/services/preferences";
import { createRecurring } from "@/server/services/recurring";
import { restoreBackup } from "@/server/services/restore";
import { loadSample, prepareTutorial } from "@/server/services/sample";
import { createTransaction, searchTransactions } from "@/server/services/transactions";
import { saveWallet } from "@/server/services/wallets";
import { newPerson } from "./helpers";

const seen = async (p: Awaited<ReturnType<typeof newPerson>>) => (await getPreferences(p.ctx)).tutorialSeen;

describe("dicas do começo no Painel", () => {
  it("cada passo sai quando é feito, sem depender da ordem", async () => {
    const [p, other] = [await newPerson(), await newPerson()];
    const left = () => missingSteps(p.ctx);
    expect(await left()).toEqual(["balance", "fixed", "entry"]);
    await createTransaction(p.ctx, p.entry(p.checking));
    expect(await left()).toEqual(["balance", "fixed"]);
    await saveWallet(p.ctx, p.checking, { name: "Conta principal", kind: "checking", color: "garoupa", balance: 150_000, creditLimit: null, closingDay: null, dueDay: null });
    expect(await left()).toEqual(["fixed"]);
    await createRecurring(p.ctx, {
      kind: "expense", description: "Aluguel", amount: 120_000, walletId: p.checking, categoryId: null, method: "pix", frequency: "monthly", nextDate: "2027-01-05", endDate: null, autopay: false, investmentId: null,
    });
    expect(await left()).toEqual([]);
    expect(await missingSteps(other.ctx)).toEqual(["balance", "fixed", "entry"]);
  });
});

describe("tutorial do primeiro acesso", () => {
  it("espera toda conta nova, e aparece uma vez só", async () => {
    const p = await newPerson();
    expect(await seen(p)).toBe(false);
    await finishTutorial(p.ctx, false);
    expect(await seen(p)).toBe(true);
  });

  it("enche de exemplo a conta vazia, mesmo com dois cliques ao mesmo tempo", async () => {
    const p = await newPerson();
    expect(await Promise.all([prepareTutorial(p.ctx), prepareTutorial(p.ctx)])).toEqual([{ sample: true }, { sample: true }]);
    expect(await prepareTutorial(p.ctx)).toEqual({ sample: true });
    expect(await getPreferences(p.ctx)).toMatchObject({ sample: true, tutorialSeen: false });
  });

  it("não mistura o exemplo com o que a pessoa já anotou", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Minha compra" }));
    expect(await prepareTutorial(p.ctx)).toEqual({ sample: false });
    expect(await searchTransactions(p.ctx, "mercado")).toHaveLength(0);
  });

  it("no fim, apaga o exemplo ou deixa ficar, como a pessoa escolher", async () => {
    const [clears, keeps] = [await newPerson(), await newPerson()];
    for (const p of [clears, keeps]) await prepareTutorial(p.ctx);
    await finishTutorial(clears.ctx, true);
    await finishTutorial(keeps.ctx, false);
    expect(await isUntouched(clears.ctx)).toBe(true);
    expect(await isUntouched(keeps.ctx)).toBe(false);
    expect([await seen(clears), await seen(keeps)]).toEqual([true, true]);
  });

  it("nunca apaga dados de verdade", async () => {
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Minha compra" }));
    await finishTutorial(p.ctx, true);
    expect(await searchTransactions(p.ctx, "minha compra")).toHaveLength(1);
  });

  it("não volta quando a pessoa recomeça do zero ou traz uma cópia", async () => {
    const p = await newPerson();
    await loadSample(p.ctx);
    await finishTutorial(p.ctx, false);
    const copy = JSON.stringify(await exportJson(p.ctx));
    expect(copy).not.toContain("tutorial");
    await resetData(p.ctx);
    expect(await seen(p)).toBe(true);
    await restoreBackup(p.ctx, copy);
    expect(await seen(p)).toBe(true);
  });

  it("não interrompe quem já usava o Garoupa quando ele chegou", async () => {
    const db = new PGlite();
    const migrate = async (name: string) => {
      const file = readFileSync(path.resolve(import.meta.dirname, "../../drizzle", `${name}.sql`), "utf8");
      for (const statement of file.split("--> statement-breakpoint")) await db.exec(statement);
    };
    const arrive = async (id: string) => {
      await db.query(`insert into "user" (id, name, email) values ($1, $1, $1)`, [id]);
      await db.query(`insert into preferences (user_id) values ($1)`, [id]);
    };
    await migrate("0000_inicio");
    await arrive("antiga");
    await migrate("0001_tutorial");
    await arrive("nova");
    const { rows } = await db.query(`select user_id, tutorial_seen from preferences order by user_id`);
    expect(rows).toEqual([{ user_id: "antiga", tutorial_seen: true }, { user_id: "nova", tutorial_seen: false }]);
    await db.close();
  });
});
