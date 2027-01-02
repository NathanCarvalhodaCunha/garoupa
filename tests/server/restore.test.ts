import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { transaction } from "@/server/db/schema";
import { exportCsv, exportJson } from "@/server/services/export";
import { listInvestments, saveInvestment } from "@/server/services/investments";
import { getPreferences, isUntouched, updatePreferences } from "@/server/services/preferences";
import { createRecurring } from "@/server/services/recurring";
import { BACKUP_FORMAT, restoreBackup } from "@/server/services/restore";
import { loadSample } from "@/server/services/sample";
import { confirmOccurrence, createTransaction, listPending, saveTransfer, skipOccurrence } from "@/server/services/transactions";
import { listWallets, removeWallet } from "@/server/services/wallets";
import { newPerson } from "./helpers";

type Person = Awaited<ReturnType<typeof newPerson>>;
const copyOf = async (p: Person) => JSON.stringify(await exportJson(p.ctx));
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** A cópia com o nome das coisas no lugar dos identificadores, e sem depender da ordem das linhas. */
function comparable(text: string) {
  type Row = Record<string, unknown>;
  const { preferencias, ...copy } = JSON.parse(text) as Record<string, Row[]> & { preferencias: Row };
  const names = new Map<unknown, string>();
  for (const list of ["contas", "categorias", "fixos", "metas", "investimentos"]) {
    for (const row of copy[list]) names.set(row.id, `${list} ${row.kind} ${row.name ?? row.description}`);
  }
  for (const row of copy.transacoes) if (row.installmentGroup) names.set(row.installmentGroup, `parcelas de ${row.description}`);
  const plain = (row: Row) => JSON.stringify(Object.entries(row).map(([key, value]) => [key, names.get(value) ?? (key === "id" ? "" : value)]));
  const lists = Object.entries(copy).filter(([, rows]) => Array.isArray(rows)).map(([key, rows]) => [key, rows.map(plain).sort()]);
  return { ...Object.fromEntries(lists), preferencias: { ...preferencias, createdAt: null } };
}

/** Uma conta com um pouco de tudo que o banco guarda. */
async function busyPerson() {
  const p = await newPerson("2026-12-20");
  await loadSample(p.ctx);
  const [checking, cash] = await listWallets(p.ctx);
  await createTransaction(p.ctx, p.entry(checking.id, { description: "Presente: \"café\" & 100% de açúcar", notes: "linha 1\nlinha 2" }));
  const imported = await createTransaction(p.ctx, p.entry(checking.id, { description: "Veio do banco" }));
  await p.ctx.db.update(transaction).set({ importKey: "2026-12-20|10000|VEIO DO BANCO" }).where(and(eq(transaction.userId, p.ctx.userId), eq(transaction.id, imported[0])));
  await saveTransfer(p.ctx, null, { fromWalletId: checking.id, toWalletId: cash.id, amount: 1_000, date: "2026-12-19", description: null, invoiceMonth: null });
  await removeWallet(p.ctx, cash.id);
  await updatePreferences(p.ctx, { monthlyLimit: 410_000, note: "arara" });
  const investmentId = await saveInvestment(p.ctx, null, { name: "Poupança do mês", institution: null, kind: "savings", indexer: "manual", rate: 0, maturity: null });
  const saving = await createRecurring({ ...p.ctx, today: "2026-11-01" }, {
    kind: "investment", description: "", amount: 12_000, walletId: checking.id, categoryId: null, method: "transfer", frequency: "monthly",
    nextDate: "2026-11-10", endDate: null, autopay: false, investmentId,
  });
  await confirmOccurrence(p.ctx, { recurringId: saving, date: "2026-11-10" });
  return p;
}

describe("trazer uma cópia de volta", () => {
  it("devolve tudo como estava, com outros identificadores, e não mexe em quem fez a cópia", async () => {
    const before = await busyPerson();
    const text = await copyOf(before);
    const after = await newPerson("2026-12-20");
    const restored = await restoreBackup(after.ctx, text);
    const again = await copyOf(after);

    expect(comparable(again)).toEqual(comparable(text));
    expect(restored.transactions).toBe(JSON.parse(text).transacoes.length);
    expect((again.match(UUID) ?? []).filter((id) => text.includes(id))).toEqual([]);
    expect(await copyOf(before)).toBe(text);

    const totals = async (p: Person) => (await listWallets(p.ctx, { archived: true })).map((w) => [w.name, w.balance, w.archived]);
    expect(await totals(after)).toEqual(await totals(before));
    expect(await getPreferences(after.ctx)).toMatchObject({ monthlyLimit: 410_000, note: "arara", sample: true });
  });

  it("traz o investimento fixo com o que já foi aplicado e com o que falta confirmar", async () => {
    const after = await newPerson("2026-12-20");
    await restoreBackup(after.ctx, await copyOf(await busyPerson()));
    const saved = (await listInvestments(after.ctx)).positions.find((p) => p.name === "Poupança do mês")!;
    expect(saved.position.invested).toBe(12_000);
    const waiting = (await listPending(after.ctx, "2026-12-31")).filter((e) => e.kind === "investment");
    expect(waiting).toMatchObject([{ description: "Poupança do mês", date: "2026-12-10" }]);
    await confirmOccurrence(after.ctx, { recurringId: waiting[0].recurringId!, date: "2026-12-10" });
    expect((await listInvestments(after.ctx)).positions.find((p) => p.id === saved.id)!.position.invested).toBe(24_000);
  });

  it("uma cópia feita antes de existir investimento fixo continua servindo", async () => {
    const source = await newPerson("2026-12-20");
    await loadSample(source.ctx);
    const text = await copyOf(source);
    const old = JSON.parse(text);
    old.formato = 1;
    for (const rule of old.fixos) delete rule.investmentId;
    for (const entry of old.movimentosDosInvestimentos) { delete entry.recurringId; delete entry.occurrenceDate; }
    const p = await newPerson("2026-12-20");
    await restoreBackup(p.ctx, JSON.stringify(old));
    expect(comparable(await copyOf(p))).toEqual(comparable(text));
  });

  it("não passa por cima de uma conta em uso", async () => {
    const text = await copyOf(await busyPerson());
    const p = await newPerson();
    await createTransaction(p.ctx, p.entry(p.checking, { description: "Minha compra" }));
    const before = await copyOf(p);
    await expect(restoreBackup(p.ctx, text)).rejects.toThrow(/já tem coisas anotadas/);
    expect(await copyOf(p)).toBe(before);
  });

  it("dois envios juntos trazem uma vez só", async () => {
    const text = await copyOf(await busyPerson());
    const p = await newPerson("2026-12-20");
    const results = await Promise.allSettled([restoreBackup(p.ctx, text), restoreBackup(p.ctx, text)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(JSON.parse(await copyOf(p)).transacoes).toHaveLength(JSON.parse(text).transacoes.length);
  });

  it("registra o débito automático que venceu depois da cópia e respeita o que foi pulado", async () => {
    const p = await newPerson("2026-12-20");
    const rule = await createRecurring(p.ctx, {
      kind: "expense", description: "Academia", amount: 9_900, walletId: p.checking, categoryId: null, method: "debit",
      frequency: "weekly", nextDate: "2026-12-14", endDate: null, autopay: true, investmentId: null,
    });
    await skipOccurrence(p.ctx, rule, "2026-12-28");
    const text = await copyOf(p);
    const later = await newPerson("2027-01-06");
    await restoreBackup(later.ctx, text);
    const dates = JSON.parse(await copyOf(later)).transacoes.map((t: { date: string }) => t.date).sort();
    expect(dates).toEqual(["2026-12-14", "2026-12-21", "2027-01-04"]);
  });

  it("explica quando o arquivo não serve", async () => {
    const p = await newPerson();
    const text = await copyOf(p);
    await expect(restoreBackup(p.ctx, await exportCsv(p.ctx))).rejects.toThrow(/não é uma cópia completa do Garoupa/);
    await expect(restoreBackup(p.ctx, "[]")).rejects.toThrow(/não é uma cópia completa do Garoupa/);
    await expect(restoreBackup(p.ctx, JSON.stringify({ ...JSON.parse(text), formato: BACKUP_FORMAT + 1 }))).rejects.toThrow(/versão mais nova/);
  });

  it("recusa uma cópia que não fecha e deixa a conta como estava", async () => {
    const source = JSON.parse(await copyOf(await busyPerson()));
    const p = await newPerson("2026-12-20");
    const before = await copyOf(p);
    const changes: Array<[string, (copy: typeof source) => void]> = [
      ["conta que falta", (c) => c.contas.splice(0, 1)],
      ["categoria que falta", (c) => (c.categorias = c.categorias.filter((row: { slug: string }) => row.slug !== "mercado"))],
      ["transação repetida", (c) => c.transacoes.push(c.transacoes[0])],
      ["dono escolhido no arquivo", (c) => (c.transacoes[0].userId = "outra-pessoa")],
      ["valor negativo", (c) => (c.transacoes[0].amount = -1)],
      ["valor quebrado", (c) => (c.transacoes[0].amount = 10.5)],
      ["data impossível", (c) => (c.transacoes[0].date = "2026-02-31")],
      ["investimento que falta", (c) => (c.investimentos = [])],
      ["investimento fixo sem investimento", (c) => (c.fixos.find((r: { kind: string }) => r.kind === "investment").investmentId = null)],
      ["cartão sem dia de vencimento", (c) => (c.contas.find((w: { kind: string }) => w.kind === "credit_card").dueDay = null)],
      ["categorias com o mesmo nome", (c) => (c.categorias.find((row: { slug: string }) => row.slug === "lazer").name = "MERCADO")],
      ["transferência sem destino", (c) => (c.transacoes.find((t: { kind: string }) => t.kind === "transfer").toWalletId = null)],
      ["caractere que o banco não guarda", (c) => (c.contas[0].name = "a\u0000b")],
      ["lista que falta", (c) => delete c.metas],
    ];
    for (const [name, change] of changes) {
      const copy = structuredClone(source);
      change(copy);
      await expect(restoreBackup(p.ctx, JSON.stringify(copy)), name).rejects.toThrow(/incompleta ou foi alterada/);
    }
    expect(await copyOf(p)).toBe(before);
    expect(await isUntouched(p.ctx)).toBe(true);
  });

  it("aguenta uma vida inteira de transações", async () => {
    const p = await newPerson("2026-12-20");
    await createTransaction(p.ctx, p.entry(p.checking));
    const copy = JSON.parse(await copyOf(p));
    const [model] = copy.transacoes;
    copy.transacoes = Array.from({ length: 6_000 }, (_, i) => ({ ...model, id: `t-${i}`, amount: 100 + i }));
    const other = await newPerson("2026-12-20");
    expect((await restoreBackup(other.ctx, JSON.stringify(copy))).transactions).toBe(6_000);
    expect(await other.balance((await listWallets(other.ctx))[0].id)).toBe(-(6_000 * 100 + (5_999 * 6_000) / 2));
  }, 60_000);
});
