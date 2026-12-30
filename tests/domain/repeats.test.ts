import { describe, expect, it } from "vitest";
import { findRepeats } from "@/domain/repeats";
import type { LedgerEntry } from "@/domain/types";

const today = "2026-12-20";
const bill = (date: string, amount: number, over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  key: date, transactionId: date, depositId: null, kind: "expense", description: "Streaming", amount, date, walletId: "cartao", categoryId: "lazer", method: "credit",
  status: "done", recurringId: null, occurrenceDate: null, installment: null, onCard: true, invoiceMonth: null, notes: null, ...over,
});
const three = [bill("2026-10-12", 3_990), bill("2026-11-12", 3_990), bill("2026-12-12", 3_990)];

describe("achar o que se repete", () => {
  it("três meses seguidos viram sugestão com o próximo vencimento", () => {
    expect(findRepeats(three, [], today)).toEqual([
      { key: "expense:streaming", kind: "expense", description: "Streaming", amount: 3_990, walletId: "cartao", categoryId: "lazer", method: "credit", nextDate: "2027-01-12", times: 3 },
    ]);
  });
  it("não sugere o que já é fixo, mesmo escrito de outro jeito", () => expect(findRepeats(three, ["STREAMING"], today)).toEqual([]));
  it("dois meses ainda é pouco", () => expect(findRepeats(three.slice(1), [], today)).toEqual([]));
  it("mercado toda semana não é conta mensal", () => {
    expect(findRepeats(["2026-12-01", "2026-12-08", "2026-12-15"].map((d) => bill(d, 10_000)), [], today)).toEqual([]);
  });
  it("valor muito diferente não é a mesma conta", () => {
    expect(findRepeats([bill("2026-10-12", 3_990), bill("2026-11-12", 9_900), bill("2026-12-12", 3_990)], [], today)).toEqual([]);
  });
  it("assinatura cancelada há meses não volta", () => expect(findRepeats(three, [], "2027-03-01")).toEqual([]));
  it("conta que varia pouco sugere a média", () => {
    expect(findRepeats([bill("2026-10-12", 10_000), bill("2026-11-12", 11_000), bill("2026-12-12", 12_000)], [], today)[0].amount).toBe(11_000);
  });
});
