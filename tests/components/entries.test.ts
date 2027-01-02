import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Entries, MOST_ROWS, WaitingEntries } from "@/components/entry/entries";
import { addDays } from "@/domain/dates";
import type { LedgerEntry } from "@/domain/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/actions/finance", () => ({}));

const TODAY = "2026-12-20";
const names = { wallets: { w: "Conta" }, categories: {} };
const entry = (i: number, date: string): LedgerEntry => ({
  key: `k${i}`, transactionId: `t${i}`, depositId: null, kind: "expense", description: "Café", amount: 500, date, walletId: "w", categoryId: null, method: "pix",
  status: "done", onCard: false, invoiceMonth: null, installment: null, recurringId: null, occurrenceDate: null, notes: null,
});
const transfer = (id: string, date: string) => ({ id, description: "Pix para mim", amount: 100, date, walletId: "w", toWalletId: "w", invoiceMonth: null });
const rows = (html: string) => html.split("<li").length - 1;

describe("lista com milhares de lançamentos", () => {
  // Do mais novo para o mais antigo, cem por dia.
  const many = (count: number) => Array.from({ length: count }, (_, i) => entry(i, addDays(TODAY, -Math.floor(i / 100))));

  it("até o teto, mostra tudo e não avisa nada", () => {
    const html = renderToStaticMarkup(createElement(Entries, { entries: many(MOST_ROWS), transfers: [transfer("x", "2026-01-01")], names, today: TODAY }));
    expect(rows(html)).toBe(MOST_ROWS + 1);
    expect(html).not.toContain("Aqui aparecem");
  });

  it("passando dele, para no teto, diz quantos ficaram de fora e não mostra um dia pela metade do que houve nele", () => {
    const inside = transfer("dentro", addDays(TODAY, -3));
    const outside = transfer("fora", addDays(TODAY, -12));
    const html = renderToStaticMarkup(createElement(Entries, { entries: many(MOST_ROWS + 500), transfers: [inside, outside], names, today: TODAY }));
    expect(rows(html)).toBe(MOST_ROWS + 1);
    expect(html).toContain("Aqui aparecem 1.001 de 1.502 lançamentos.");
  });

  it("o que falta confirmar segue a mesma regra", () => {
    const html = renderToStaticMarkup(createElement(WaitingEntries, { entries: many(MOST_ROWS + 1).reverse(), names, today: TODAY, showDate: true }));
    expect(rows(html)).toBe(MOST_ROWS);
    expect(html).toContain("Aqui aparecem 1.000 de 1.001 lançamentos.");
  });
});
