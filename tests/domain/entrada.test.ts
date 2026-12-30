import { describe, expect, it } from "vitest";
import { tidy } from "@/domain/import/types";
import { DEFAULT_CATEGORIES, suggestCategory } from "@/domain/categories";
import { looksLikeCardStatement, parseCsv } from "@/domain/import/csv";
import { decodeBankFile, parseOfx } from "@/domain/import/ofx";
import { ImportError } from "@/domain/import/types";
import { parseQuickEntry } from "@/domain/quick-entry";

const wallets = [
  { id: "cc", name: "Conta corrente", kind: "checking" },
  { id: "nu", name: "Nubank", kind: "credit_card" },
  { id: "din", name: "Carteira", kind: "cash" },
] as const;
// 25/12/2026 é uma sexta-feira.
const read = (text: string) => parseQuickEntry(text, { today: "2026-12-25", wallets: [...wallets] });

describe("lançar escrevendo", () => {
  it.each([
    ["mercado 45,90 ontem no pix", { description: "Mercado", amount: 4590, date: "2026-12-24", method: "pix", kind: "expense" }],
    ["geladeira 2400 em 10x no nubank", { description: "Geladeira", amount: 240000, installments: 10, walletId: "nu", method: "credit" }],
    ["10x de 240 geladeira", { description: "Geladeira", amount: 240000, installments: 10, walletId: "nu", method: "credit" }],
    ["recebi 1500 freela dia 5", { description: "Freela", amount: 150000, date: "2026-12-05", kind: "income" }],
    ["salário 3.200,00", { description: "Salário", amount: 320000, kind: "income", date: "2026-12-25" }],
    ["almoço 32 reais anteontem dinheiro", { description: "Almoço", amount: 3200, date: "2026-12-23", method: "cash", walletId: "din" }],
    ["aluguel 900 dia 10 boleto", { description: "Aluguel", amount: 90000, date: "2026-12-10", method: "boleto" }],
    ["netflix 44,90 todo mês", { description: "Netflix", amount: 4490, frequency: "monthly" }],
    ["+150 reembolso da consulta", { description: "Reembolso da consulta", amount: 15000, kind: "income" }],
    ["R$ 23,50 uber na terça", { description: "Uber", amount: 2350, date: "2026-12-22" }],
    ["paguei 80 de luz dia 28", { description: "Luz", amount: 8000, date: "2026-11-28" }],
    ["pão de queijo 12", { description: "Pão de queijo", amount: 1200 }],
    ["2 pizzas 89,90 crédito", { description: "2 pizzas", amount: 8990, walletId: "nu", method: "credit" }],
    ["presente 120 15/11", { description: "Presente", amount: 12000, date: "2026-11-15" }],
    ["gasolina 200 na sexta", { description: "Gasolina", amount: 20000, date: "2026-12-18" }],
    ["seguro 1.250 por ano", { description: "Seguro", amount: 125000, frequency: "yearly" }],
    ["tênis 300 em 3 vezes no Nubank", { description: "Tênis", amount: 30000, installments: 3, walletId: "nu" }],
  ])("%s", (text, expected) => expect(read(text)).toMatchObject(expected));

  it("sem o ano, vale o dia mais perto de hoje", () => {
    const on = (today: string, text: string) => parseQuickEntry(text, { today, wallets: [...wallets] }).date;
    expect(on("2027-01-05", "mercado 80 28/12")).toBe("2026-12-28");
    expect(on("2026-12-20", "dentista 200 05/01")).toBe("2027-01-05");
    // Longe dos dois lados, vale este ano. O que já foi pago nunca fica no futuro.
    expect(on("2027-01-05", "curso 300 20/05")).toBe("2027-05-20");
    expect(on("2027-01-05", "paguei 80 de luz 20/05")).toBe("2026-05-20");
    expect(on("2027-01-05", "mercado 80 28/12/2025")).toBe("2025-12-28");
    expect(on("2027-01-05", "mercado 80 31/02")).toBe("2027-01-05");
  });

  it("um fixo escrito depois do dia começa no mês que vem", () => {
    expect(read("aluguel 1200 todo mês dia 5")).toMatchObject({ frequency: "monthly", amount: 120000, date: "2027-01-05" });
    expect(read("aluguel 1200 todo mês dia 28")).toMatchObject({ frequency: "monthly", date: "2026-12-28" });
    expect(read("paguei aluguel 1200 todo mês dia 5")).toMatchObject({ frequency: "monthly", date: "2026-12-05" });
  });

  it("\"todo dia 5\" também é um fixo, mas \"todo dia\" sozinho não", () => {
    expect(read("aluguel 1200 todo dia 5")).toMatchObject({ frequency: "monthly", amount: 120000, date: "2027-01-05", description: "Aluguel" });
    expect(read("todo dia 28 internet 99,90")).toMatchObject({ frequency: "monthly", amount: 9990, date: "2026-12-28", description: "Internet" });
    expect(read("café 5 todo dia")).toMatchObject({ frequency: null, amount: 500 });
  });

  it("não inventa valor quando não há", () => {
    expect(read("mercado ontem")).toMatchObject({ amount: null, description: "Mercado" });
    expect(read("")).toMatchObject({ amount: null, description: "" });
  });

  it("não confunde palavras com campos internos do JavaScript", () => {
    expect(read("constructor 10")).toMatchObject({ description: "Constructor", amount: 1000, method: null });
  });
});

describe("categoria sugerida", () => {
  const categories = DEFAULT_CATEGORIES.map((c) => ({ id: c.slug, slug: c.slug, name: c.name, kind: c.kind }));
  const suggest = (text: string, history = new Map<string, string>()) => suggestCategory(text, "expense", categories, history);
  it("reconhece palavras comuns, com ou sem acento", () => {
    expect(suggest("Supermercado Pão de Açúcar")).toBe("mercado");
    expect(suggest("Almoço de domingo")).toBe("restaurante");
    expect(suggest("Uber para casa")).toBe("transporte");
    expect(suggest("Remédio")).toBe("saude");
    expect(suggest("Sobrancelha")).toBe("beleza");
    expect(suggest("xyz")).toBeNull();
  });
  it("aprende com o que a pessoa já fez", () => {
    expect(suggest("Almoço", new Map([["expense:almoco", "mercado"]]))).toBe("mercado");
    expect(suggest("Almoço", new Map([["expense:almoco", "categoria-apagada"]]))).toBe("restaurante");
  });
  it("não acha palavra dentro de outra", () => expect(suggest("Barbante")).toBeNull());
  it("entre duas palavras conhecidas, vale a mais específica", () => {
    expect(suggest("LIVRARIA CAFÉ & CIA")).toBe("educacao");
    expect(suggest("Loja de ração")).toBe("pets");
    expect(suggest("APPLE.COM/BILL SAO PAULO")).toBe("assinaturas");
  });
  it("cada palavra está escrita do jeito que a busca lê e aponta para uma categoria só", () => {
    for (const kind of ["income", "expense"] as const) {
      const words = DEFAULT_CATEGORIES.filter((c) => c.kind === kind).flatMap((c) => c.words);
      expect(words.filter((word) => !/^[a-z0-9]+( [a-z0-9]+)*$/.test(word))).toEqual([]);
      expect(words.filter((word, i) => words.indexOf(word) !== i)).toEqual([]);
    }
  });
});

const OFX = `OFXHEADER:100
CHARSET:1252
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000[-3:BRT]<TRNAMT>-45.90<FITID>A1<MEMO>Compra no d&eacute;bito &amp; tarifa</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT</TRNTYPE>
<DTPOSTED>20261205</DTPOSTED>
<TRNAMT>1500,00</TRNAMT>
<FITID>A2</FITID>
<NAME>PIX RECEBIDO</NAME>
<MEMO>Cliente</MEMO>
</STMTTRN>
<STMTTRN><DTPOSTED>20261206<TRNAMT>-10.00<FITID>A3<MEMO>Tarifa</STMTTRN>
<STMTTRN><DTPOSTED>20261206<TRNAMT>-10.00<FITID>A3<MEMO>Tarifa</STMTTRN>
<STMTTRN><DTPOSTED>20261399<TRNAMT>-10.00<FITID>A4<MEMO>Ruim</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("extratos", () => {
  it("lê OFX com e sem fechamento de tags", () => {
    const { rows, skipped } = parseOfx(OFX);
    expect(rows.map((r) => [r.date, r.amount])).toEqual([["2026-12-10", -4590], ["2026-12-05", 150000], ["2026-12-06", -1000], ["2026-12-06", -1000]]);
    expect(rows[1].description).toBe("PIX RECEBIDO Cliente");
    expect(new Set(rows.map((r) => r.key)).size).toBe(4);
    expect(skipped).toHaveLength(1);
    expect(parseOfx(OFX).rows.map((r) => r.key)).toEqual(rows.map((r) => r.key));
  });

  it("lê CSV de conta, com vírgula e identificador", () => {
    const { rows } = parseCsv("Data,Valor,Identificador,Descrição\n10/12/2026,-45.90,abc,\"Compra, mercado\"\n11/12/2026,1500.00,def,Pix recebido\n");
    expect(rows).toEqual([
      { key: "csv:abc:2026-12-10:-4590", date: "2026-12-10", description: "Compra, mercado", amount: -4590 },
      { key: "csv:def:2026-12-11:150000", date: "2026-12-11", description: "Pix recebido", amount: 150000 },
    ]);
  });

  it("pula o cabeçalho do banco e lê ponto e vírgula com valores brasileiros", () => {
    const { rows, skipped } = parseCsv("Extrato Conta Corrente\nConta ;123\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n10/12/2026;Pix enviado;Padaria;-1.045,90;10,00\nTotal;;;;\n");
    expect(rows).toMatchObject([{ date: "2026-12-10", amount: -104590, description: "Padaria" }]);
    expect(skipped).toHaveLength(1);
  });

  it("entende colunas separadas de crédito e débito", () => {
    const { rows } = parseCsv("Data;Histórico;Crédito;Débito\n01/12/2026;Salário;3.000,00;\n02/12/26;Luz;;200,00\n");
    expect(rows.map((r) => [r.date, r.amount])).toEqual([["2026-12-01", 300000], ["2026-12-02", -20000]]);
  });

  it("percebe fatura de cartão com sinais trocados", () => {
    expect(looksLikeCardStatement(parseCsv("date,title,amount\n2026-12-10,Mercado,45.90\n2026-12-11,Uber,20.00\n2026-12-12,Pagamento recebido,-65.90\n").rows)).toBe(true);
  });

  it("explica quando não entende o arquivo", () => {
    expect(() => parseCsv("a;b\n1;2")).toThrow(ImportError);
    expect(() => parseOfx("oi")).toThrow(ImportError);
  });

  it("acerta a codificação dos arquivos de banco", () => {
    const latin = Uint8Array.from([...`CHARSET:1252\nCaf`].map((c) => c.charCodeAt(0)).concat(0xe9));
    expect(decodeBankFile(latin)).toContain("Café");
    expect(decodeBankFile(new TextEncoder().encode("CHARSET:1252\nCafé"))).toContain("Café");
    expect(decodeBankFile(new TextEncoder().encode("\ufeffData;Valor"))).toBe("Data;Valor");
  });
});

describe("descrição de banco", () => {
  it("tira o grito e respeita siglas, preposições e quem já veio arrumado", () => {
    expect(tidy("PADARIA DO BAIRRO")).toBe("Padaria do Bairro");
    expect(tidy("PIX ENVIADO JOÃO DA SILVA")).toBe("Pix Enviado João da Silva");
    expect(tidy("DÉBITO IPVA 2026")).toBe("Débito IPVA 2026");
    expect(tidy("Mercado LTDA")).toBe("Mercado LTDA");
    expect(tidy("99 POP")).toBe("99 Pop");
    expect(tidy("A&B")).toBe("A&B");
  });
});
