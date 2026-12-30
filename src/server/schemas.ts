import { z } from "zod";
import { isIsoDate, isMonthKey } from "../domain/dates";
import { INDEXERS, INVESTMENT_KINDS } from "../domain/investments";
import { FREQUENCIES } from "../domain/recurrence";
import { FIXED_KINDS, METHODS, NOTES, WALLET_KINDS } from "../domain/types";

/** Até R$ 1 bilhão: acima disso é erro de digitação, e a soma ainda cabe num número exato. */
const MAX = 100_000_000_000;
const HUGE = "Esse valor passa de R$ 1 bilhão. Confira se não sobrou um zero.";

export const id = z.string().min(1).max(64);
export const amount = z.number({ error: "Diga o valor." }).int().positive("O valor precisa ser maior que zero.").max(MAX, HUGE);
export const signedAmount = z.number({ error: "Diga o valor." }).int().min(-MAX, HUGE).max(MAX, HUGE);
export const date = z.string({ error: "Escolha a data." }).refine(isIsoDate, "Confira a data, principalmente o ano.");
export const month = z.string().refine(isMonthKey, "Mês inválido.");
const text = (max: number, empty: string) => z.string({ error: empty }).trim().min(1, empty).max(max, `Use até ${max} caracteres.`);
const optionalText = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres.`).nullable().transform((v) => v || null);
const kind = z.enum(["income", "expense"]);
const note = z.enum(NOTES);
const day = z.number({ error: "Diga o dia." }).int().min(1, "Use um dia de 1 a 31.").max(31, "Use um dia de 1 a 31.");

export const transactionInput = z.object({
  kind,
  description: text(120, "Diga do que se trata."),
  amount,
  date,
  walletId: id,
  categoryId: id.nullable(),
  method: z.enum(METHODS),
  paid: z.boolean(),
  installments: z.number().int().min(1).max(120, "Dá para dividir em até 120 vezes."),
  invoiceMonth: month.nullable(),
  notes: optionalText(1000),
});

export const transferInput = z.object({
  fromWalletId: id, toWalletId: id, amount, date, description: optionalText(120), invoiceMonth: month.nullable(),
});

export const recurringInput = z.object({
  kind: z.enum(FIXED_KINDS),
  description: text(120, "Diga do que se trata."),
  amount,
  walletId: id,
  categoryId: id.nullable(),
  method: z.enum(METHODS),
  frequency: z.enum(FREQUENCIES),
  nextDate: date,
  endDate: date.nullable(),
  autopay: z.boolean(),
  investmentId: id.nullable(),
});

export const walletInput = z.object({
  name: text(60, "Dê um nome para a conta."),
  kind: z.enum(WALLET_KINDS),
  color: note,
  balance: signedAmount.nullable(),
  creditLimit: amount.nullable(),
  closingDay: day.nullable(),
  dueDay: day.nullable(),
});

export const categoryInput = z.object({ name: text(40, "Dê um nome para a categoria."), kind, icon: z.string().max(20), color: note, budget: amount.nullable() });

export const goalInput = z.object({ name: text(60, "Dê um nome para a meta."), target: amount, deadline: date.nullable(), color: note, investmentId: id.nullable() });

export const investmentInput = z.object({
  name: text(80, "Dê um nome para o investimento."),
  institution: optionalText(60),
  kind: z.enum(INVESTMENT_KINDS),
  indexer: z.enum(INDEXERS),
  rate: z.number({ error: "Diga a taxa." }).min(-50, "Confira a taxa.").max(1000, "Confira a taxa."),
  maturity: date.nullable(),
});

export const investmentEntryInput = z.object({
  kind: z.enum(["deposit", "withdrawal", "valuation"]),
  amount: z.number({ error: "Diga o valor." }).int().min(0).max(MAX, HUGE),
  date,
  walletId: id.nullable(),
}).refine((v) => v.kind === "valuation" || v.amount > 0, { message: "O valor precisa ser maior que zero.", path: ["amount"] });

/** Linha apagada que o navegador devolve ao clicar em "Desfazer". O dono é sempre o da sessão. */
export const snapshot = z.object({
  id,
  userId: id,
  kind: z.enum(["income", "expense", "transfer"]),
  description: z.string().max(200),
  amount,
  date,
  walletId: id,
  toWalletId: id.nullable(),
  categoryId: id.nullable(),
  method: z.enum(METHODS),
  paid: z.boolean(),
  invoiceMonth: month.nullable(),
  installmentGroup: id.nullable(),
  installmentNumber: z.number().int().min(1).max(120).nullable(),
  installmentCount: z.number().int().min(1).max(120).nullable(),
  recurringId: id.nullable(),
  occurrenceDate: date.nullable(),
  notes: z.string().max(1000).nullable(),
  importKey: z.string().max(300).nullable(),
  createdAt: z.coerce.date(),
});

/** Folga até os 10 MB que uma ação aceita (next.config.ts). Dá mais de dez anos de transações. */
export const MAX_COPY_BYTES = 9_000_000;
export const copyInput = z.object({ text: z.string().max(MAX_COPY_BYTES, "Este arquivo passa de 9 MB, o máximo que dá para trazer por aqui.") });

export const preferencesInput = z.object({ monthlyLimit: amount.nullable(), note, onboarded: z.boolean() }).partial();

/** Um extrato de um ano cabe com folga; acima disso é melhor dividir o arquivo. */
export const MAX_IMPORT = 3000;
export const importedRow = z.object({
  key: z.string().min(1).max(300),
  date,
  description: text(120, "Uma das linhas está sem descrição."),
  amount: signedAmount.refine((v) => v !== 0, "Uma das linhas está sem valor."),
});
const rowsOf = <T extends z.ZodType>(row: T) => z.array(row).min(1, "Escolha ao menos uma linha.").max(MAX_IMPORT, `Dá para importar até ${MAX_IMPORT.toLocaleString("pt-BR")} linhas por vez. Baixe um período menor.`);
export const importPreviewInput = z.object({ walletId: id, rows: rowsOf(importedRow) });
export const importInput = z.object({
  walletId: id,
  invoiceMonth: month.nullable(),
  rows: rowsOf(importedRow.extend({ categoryId: id.nullable(), otherWalletId: id.nullable(), fixed: z.object({ recurringId: id, date }).nullable() })),
});
