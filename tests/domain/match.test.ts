import { describe, expect, it } from "vitest";
import { dateInInvoice, looksLikeInvoicePayment, matchRows, type Expected, type Known } from "@/domain/import/match";
import type { ImportedRow } from "@/domain/import/types";

const row = (description: string, amount: number, date: string, key = `${description}${date}${amount}`): ImportedRow => ({ key, date, description, amount });
const known = (description: string, effect: number, date: string, importKey: string | null = null): Known => ({ id: `${description}${date}`, description, effect, date, importKey });
const states = (rows: ImportedRow[], list: Known[] = [], expected: Expected[] = []) => matchRows(rows, list, expected).map((m) => m.state);

describe("comparar o extrato com o que já existe", () => {
  it("reconhece o que veio do mesmo arquivo antes", () => {
    const a = row("PADARIA", -500, "2026-12-01");
    expect(states([a], [known("Padaria", -500, "2026-12-01", a.key)])).toEqual(["imported"]);
  });

  it("acha o que foi anotado à mão com até três dias de diferença", () => {
    const list = [known("Mercado", -8_250, "2026-12-10")];
    expect(states([row("SUPERMERCADO X", -8_250, "2026-12-12")], list)).toEqual(["similar"]);
    expect(states([row("SUPERMERCADO X", -8_250, "2026-12-14")], list)).toEqual(["new"]);
    expect(states([row("ESTORNO", 8_250, "2026-12-10")], list)).toEqual(["new"]);
  });

  it("duas compras iguais não viram uma só", () => {
    const rows = [row("CAFÉ", -500, "2026-12-01", "a"), row("CAFÉ", -500, "2026-12-01", "a#2")];
    expect(states(rows, [known("Café", -500, "2026-12-01")])).toEqual(["similar", "new"]);
  });

  it("uma linha já importada não toma o lugar da vizinha igual", () => {
    const [monday, tuesday] = [row("CAFÉ", -500, "2026-12-07"), row("CAFÉ", -500, "2026-12-08")];
    expect(states([tuesday, monday], [known("CAFÉ", -500, "2026-12-07", monday.key)])).toEqual(["new", "imported"]);
  });

  const light: Expected = { recurringId: "luz", date: "2026-12-10", kind: "expense", description: "Conta de luz", amount: 18_000 };
  const rent: Expected = { recurringId: "aluguel", date: "2026-12-05", kind: "expense", description: "Aluguel", amount: 135_000 };

  it("confirma o fixo pelo nome, mesmo com valor diferente", () => {
    const [match] = matchRows([row("DEBITO AUT. CONTA DE LUZ", -20_310, "2026-12-11")], [], [rent, light]);
    expect(match).toEqual({ state: "fixed", recurringId: "luz", date: "2026-12-10", description: "Conta de luz" });
  });
  it("sem o nome, só o valor exato e perto da data confirma o fixo", () => {
    expect(states([row("PIX ENVIADO JOAO", -135_000, "2026-12-07")], [], [rent])).toEqual(["fixed"]);
    expect(states([row("PIX ENVIADO JOAO", -135_000, "2026-12-12")], [], [rent])).toEqual(["new"]);
    expect(states([row("PIX ENVIADO JOAO", -134_000, "2026-12-07")], [], [rent])).toEqual(["new"]);
    expect(states([row("PIX RECEBIDO", 135_000, "2026-12-05")], [], [rent])).toEqual(["new"]);
  });
  it("cada fixo explica uma linha só", () => {
    expect(states([row("ALUGUEL", -135_000, "2026-12-05", "a"), row("ALUGUEL", -135_000, "2026-12-05", "b")], [], [rent])).toEqual(["fixed", "new"]);
  });
});

describe("fatura do cartão", () => {
  it("leva a parcela antiga para o mês da fatura e não mexe nas compras do período", () => {
    const period = { opensOn: "2026-11-27" };
    expect(dateInInvoice("2026-09-14", period)).toBe("2026-12-14");
    expect(dateInInvoice("2026-08-31", period)).toBe("2026-11-30");
    expect(dateInInvoice("2026-12-02", period)).toBe("2026-12-02");
  });
  it("reconhece pagamento de fatura sem confundir com compra", () => {
    expect(looksLikeInvoicePayment("PAGAMENTO DE FATURA", false)).toBe(true);
    expect(looksLikeInvoicePayment("Pagto cartão crédito", false)).toBe(true);
    expect(looksLikeInvoicePayment("Pagamento recebido", true)).toBe(true);
    expect(looksLikeInvoicePayment("PAGAMENTO BOLETO CONDOMINIO", false)).toBe(false);
    expect(looksLikeInvoicePayment("PAGUE MENOS FARMACIA", true)).toBe(false);
  });
});
