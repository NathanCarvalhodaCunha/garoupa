import { asc, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { formatDate, monthName } from "../../domain/dates";
import { formatAmount } from "../../domain/money";
import { METHOD_LABEL } from "../../domain/types";
import type { Ctx } from "../context";
import { category, goal, goalEntry, investment, investmentEntry, preferences, recurring, recurringSkip, transaction, wallet } from "../db/schema";
import { BACKUP_FORMAT } from "./restore";

/** Texto que começa com = + - @ vira fórmula ao abrir no Excel, também nas formas largas do teclado japonês. A aspa simples impede. */
const safe = (text: string) => (/^[=+\-@＝＋－＠\t\r\n]/.test(text) ? `'${text}` : text);
const cell = (text: string) => (/[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

const KIND = { income: "Receita", expense: "Gasto", transfer: "Transferência" } as const;
const HEADER = ["Data", "Descrição", "Valor", "Tipo", "Categoria", "Conta", "Para a conta", "Forma de pagamento", "Situação", "Parcela", "Fatura", "Observação"];

/** Todas as transações numa planilha que abre direito no Excel em português e volta pelo Importar extrato. */
export async function exportCsv({ db, userId, today }: Ctx): Promise<string> {
  const [rows, wallets, categories] = await Promise.all([
    db.select().from(transaction).where(eq(transaction.userId, userId)).orderBy(asc(transaction.date), asc(transaction.createdAt)),
    db.select({ id: wallet.id, name: wallet.name }).from(wallet).where(eq(wallet.userId, userId)),
    db.select({ id: category.id, name: category.name }).from(category).where(eq(category.userId, userId)),
  ]);
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const lines = rows.map((t) => [
    formatDate(t.date),
    safe(t.description),
    formatAmount(t.kind === "income" ? t.amount : -t.amount).replace("\u2212", "-").replace("\u2013", "-"),
    KIND[t.kind],
    safe(categoryName.get(t.categoryId ?? "") ?? ""),
    safe(walletName.get(t.walletId) ?? ""),
    safe(walletName.get(t.toWalletId ?? "") ?? ""),
    METHOD_LABEL[t.method],
    t.paid ? "Pago" : "Pendente",
    t.installmentCount ? `${t.installmentNumber} de ${t.installmentCount}` : "",
    t.invoiceMonth ? monthName(t.invoiceMonth, today) : "",
    safe(t.notes ?? ""),
  ]);
  // O sinal no começo diz ao Excel que o arquivo está em UTF-8.
  return `\ufeff${[HEADER, ...lines].map((line) => line.map(cell).join(";")).join("\r\n")}\r\n`;
}

/** Por data e, no empate, por criação. Com ordem fixa, duas cópias dos mesmos dados saem iguais. */
function inOrder(rows: Array<Record<string, unknown>>) {
  const keyed = rows.map((row) => ({ row, key: JSON.stringify([row.date, row.createdAt, row.id, row.recurringId, row.occurrenceDate]) }));
  return keyed.sort((a, b) => (a.key < b.key ? -1 : 1)).map(({ row }) => row);
}

/** São da conta, e não dos dados: o dono de cada linha e se o tutorial já foi visto. Ficam fora da cópia. */
const OF_THE_ACCOUNT = new Set(["userId", "tutorialSeen"]);

/** Cópia completa, com tudo que a pessoa guardou aqui. Quem a lê de volta é `restoreBackup`. */
export async function exportJson({ db, userId }: Ctx) {
  const own = async <T extends PgTable & { userId: unknown }>(table: T) => {
    const rows = (await db.select().from(table as PgTable).where(eq((table as unknown as typeof wallet).userId, userId))) as Array<Record<string, unknown>>;
    return inOrder(rows).map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !OF_THE_ACCOUNT.has(key))));
  };
  const [settings, wallets, categories, fixed, skipped, transactions, goals, goalEntries, investments, investmentEntries] = await Promise.all([
    own(preferences), own(wallet), own(category), own(recurring), own(recurringSkip), own(transaction), own(goal), own(goalEntry), own(investment), own(investmentEntry),
  ]);
  return {
    app: "Garoupa", formato: BACKUP_FORMAT, valores: "em centavos",
    preferencias: settings[0] ?? null, contas: wallets, categorias: categories, fixos: fixed, fixosPulados: skipped, transacoes: transactions,
    metas: goals, movimentosDasMetas: goalEntries, investimentos: investments, movimentosDosInvestimentos: investmentEntries,
  };
}
