import { describe, expect, it } from "vitest";
import { parseCsv, readCsv } from "@/domain/import/csv";
import { exportCsv, exportJson } from "@/server/services/export";
import { createTransaction, saveTransfer } from "@/server/services/transactions";
import { newPerson } from "./helpers";

describe("levar os dados embora", () => {
  it("o CSV abre no Excel, não vira fórmula e volta pelo importador", async () => {
    const p = await newPerson("2026-12-20");
    await createTransaction(p.ctx, p.entry(p.checking, { description: "=HYPERLINK(\"http://x\")", amount: 123_456, date: "2026-12-01", categoryId: p.category("mercado") }));
    await createTransaction(p.ctx, p.entry(p.checking, { kind: "income", description: "Venda; à vista", amount: 5_000, date: "2026-12-02", notes: "linha 1\nlinha 2" }));
    await saveTransfer(p.ctx, null, { fromWalletId: p.checking, toWalletId: p.cash, amount: 2_000, date: "2026-12-03", description: null, invoiceMonth: null });
    const csv = await exportCsv(p.ctx);
    expect(csv.startsWith("\ufeffData;Descrição;Valor;")).toBe(true);
    expect(csv).toContain("01/12/2026;\"'=HYPERLINK(\"\"http://x\"\")\";-1.234,56;Gasto;Mercado;");
    expect(csv).toContain("\"Venda; à vista\";50,00;Receita;");

    const back = parseCsv(csv.replace(/^\ufeff/, ""));
    expect(back.rows.map((r) => [r.date, r.amount])).toEqual([["2026-12-01", -123_456], ["2026-12-02", 5_000], ["2026-12-03", -2_000]]);
    expect(back.skipped).toEqual([]);
  });

  it("nenhum começo de fórmula passa para a planilha", async () => {
    const p = await newPerson("2026-12-20");
    for (const start of ["=", "+", "-", "@", "＝", "＋", "－", "＠", "\t=", "\r=", "\n="]) {
      await createTransaction(p.ctx, p.entry(p.checking, { description: `${start}1+1`, notes: `${start}2+2` }));
    }
    const [, ...lines] = readCsv(await exportCsv(p.ctx), ";");
    expect(lines).toHaveLength(11);
    for (const line of lines) expect([line[1], line[11]].map((text) => text[0])).toEqual(["'", "'"]);
  });

  it("a cópia completa traz só o que é da pessoa, sem o identificador interno", async () => {
    const [ana, beto] = [await newPerson(), await newPerson()];
    await createTransaction(ana.ctx, ana.entry(ana.checking, { description: "Da Ana" }));
    await createTransaction(beto.ctx, beto.entry(beto.checking, { description: "Do Beto" }));
    const copy = JSON.stringify(await exportJson(ana.ctx));
    expect(copy).toContain("Da Ana");
    expect(copy).not.toContain("Do Beto");
    expect(copy).not.toContain(ana.ctx.userId);
    expect(JSON.parse(copy).contas).toHaveLength(2);
  });
});
