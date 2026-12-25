import { describe, expect, it } from "vitest";
import { completeEntry, methodFor, parseQuickEntry, type QuickWallet } from "@/domain/quick-entry";

const wallets: QuickWallet[] = [
  { id: "conta", name: "Conta principal", kind: "checking" },
  { id: "carteira", name: "Carteira", kind: "cash" },
  { id: "cartao", name: "Azul", kind: "credit_card" },
];
const complete = (text: string, last?: string) => completeEntry(parseQuickEntry(text, { today: "2026-12-20", wallets }), wallets, last);

describe("completar um lançamento escrito", () => {
  it.each([
    ["mercado 82,50", undefined, "conta", "pix"],
    ["mercado 82,50 no débito", undefined, "conta", "debit"],
    ["mercado 82,50 no crédito", undefined, "cartao", "credit"],
    ["feira 30 em dinheiro", undefined, "carteira", "cash"],
    ["geladeira 2400 em 10x", undefined, "cartao", "credit"],
    ["mercado 82,50", "cartao", "cartao", "credit"],
    ["mercado 82,50 no débito", "cartao", "conta", "debit"],
    ["recebi salário 4000", "cartao", "conta", "pix"],
  ])("%s", (text, last, walletId, method) => {
    expect(complete(text, last)).toEqual({ walletId, method });
  });

  it("trocar para o cartão muda a forma; voltar para a conta não deixa crédito para trás", () => {
    expect(methodFor(wallets[2], "debit")).toBe("credit");
    expect(methodFor(wallets[0], "credit")).toBe("pix");
    expect(methodFor(wallets[0], "boleto")).toBe("boleto");
  });
});
