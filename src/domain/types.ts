import type { IsoDate, MonthKey } from "./dates";
import type { Cents } from "./money";

/**
 * As cores do sistema são as cédulas do Real. Cada uma tem um bicho,
 * e é pelo bicho que a pessoa escolhe a cor de uma conta ou categoria.
 */
export const NOTES = ["garoupa", "onca", "garca", "mico", "arara", "tartaruga", "beija-flor", "lobo-guara"] as const;
export type Note = (typeof NOTES)[number];
export const NOTE_LABEL: Record<Note, { animal: string; value: string }> = {
  garoupa: { animal: "Garoupa", value: "R$ 100" },
  onca: { animal: "Onça-pintada", value: "R$ 50" },
  garca: { animal: "Garça", value: "R$ 5" },
  mico: { animal: "Mico-leão", value: "R$ 20" },
  arara: { animal: "Arara", value: "R$ 10" },
  tartaruga: { animal: "Tartaruga", value: "R$ 2" },
  "beija-flor": { animal: "Beija-flor", value: "R$ 1" },
  "lobo-guara": { animal: "Lobo-guará", value: "R$ 200" },
};

export const WALLET_KINDS = ["checking", "savings", "cash", "benefit", "credit_card"] as const;
export type WalletKind = (typeof WALLET_KINDS)[number];
export const WALLET_KIND_LABEL: Record<WalletKind, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  cash: "Dinheiro",
  benefit: "Vale-refeição ou alimentação",
  credit_card: "Cartão de crédito",
};

export const METHODS = ["pix", "debit", "credit", "cash", "boleto", "transfer", "benefit"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_LABEL: Record<Method, string> = {
  pix: "Pix",
  debit: "Débito",
  credit: "Crédito",
  cash: "Dinheiro",
  boleto: "Boleto",
  transfer: "Transferência",
  benefit: "Vale",
};

export type EntryKind = "income" | "expense";
export type TransactionKind = EntryKind | "transfer";
/** O que pode ser fixo. O investimento sai da conta, mas é dinheiro guardado: não conta como gasto. */
export const FIXED_KINDS = ["income", "expense", "investment"] as const;
export type FixedKind = (typeof FIXED_KINDS)[number];

export interface InstallmentRef {
  groupId: string;
  number: number;
  count: number;
}

/** Uma linha do livro-caixa: ou já está registrada, ou é prevista por um fixo. */
export interface LedgerEntry {
  /** Id da transação ou da aplicação; nas previstas, "regra:data". */
  key: string;
  transactionId: string | null;
  /** A aplicação que um investimento fixo já virou. */
  depositId: string | null;
  kind: FixedKind;
  description: string;
  amount: Cents;
  date: IsoDate;
  walletId: string;
  categoryId: string | null;
  method: Method;
  /** done: já aconteceu. pending: ainda vai acontecer ou falta confirmar. */
  status: "done" | "pending";
  recurringId: string | null;
  occurrenceDate: IsoDate | null;
  installment: InstallmentRef | null;
  onCard: boolean;
  invoiceMonth: MonthKey | null;
  notes: string | null;
}
