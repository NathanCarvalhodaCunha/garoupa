import { addDays, dateIn, monthOf, shiftMonth, type IsoDate, type MonthKey } from "./dates";
import { splitCents, type Cents } from "./money";

export interface CardCycle {
  closingDay: number;
  dueDay: number;
}

export interface InvoicePeriod {
  /** Mês em que a fatura vence: é assim que os bancos a chamam. */
  month: MonthKey;
  opensOn: IsoDate;
  /** No dia do fechamento as compras já entram na fatura seguinte. */
  closesOn: IsoDate;
  dueOn: IsoDate;
}

/** Fecha dia 28 e vence dia 5: o vencimento cai no mês seguinte. */
const dueOffset = (card: CardCycle): number => (card.dueDay > card.closingDay ? 0 : 1);

export function invoiceMonthFor(date: IsoDate, card: CardCycle): MonthKey {
  const month = monthOf(date);
  const closingMonth = date < dateIn(month, card.closingDay) ? month : shiftMonth(month, 1);
  return shiftMonth(closingMonth, dueOffset(card));
}

export function invoicePeriod(month: MonthKey, card: CardCycle): InvoicePeriod {
  const closingMonth = shiftMonth(month, -dueOffset(card));
  return {
    month,
    opensOn: dateIn(shiftMonth(closingMonth, -1), card.closingDay),
    closesOn: dateIn(closingMonth, card.closingDay),
    dueOn: dateIn(month, card.dueDay),
  };
}

/** Fatura que está recebendo compras hoje. */
export const openInvoiceMonth = (today: IsoDate, card: CardCycle): MonthKey => invoiceMonthFor(today, card);

export type InvoiceStatus = "future" | "open" | "closed" | "overdue" | "paid" | "empty";

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  future: "Futura",
  open: "Aberta",
  closed: "Fechada",
  overdue: "Atrasada",
  paid: "Paga",
  empty: "Sem compras",
};

export function invoiceStatus(input: {
  period: InvoicePeriod;
  total: Cents;
  paid: Cents;
  today: IsoDate;
}): InvoiceStatus {
  const { period, total, paid, today } = input;
  if (today < period.opensOn) return "future";
  if (today < period.closesOn) return "open";
  if (total <= 0) return "empty";
  if (paid >= total) return "paid";
  return today > period.dueOn ? "overdue" : "closed";
}

export interface Installment {
  number: number;
  count: number;
  amount: Cents;
  date: IsoDate;
  invoiceMonth: MonthKey | null;
}

/**
 * Monta as parcelas de uma compra. No cartão, cada parcela cai numa
 * fatura seguida da outra, mesmo que o mês seja mais curto.
 */
export function buildInstallments(input: {
  total: Cents;
  count: number;
  firstDate: IsoDate;
  card?: CardCycle | null;
}): Installment[] {
  const { total, count, firstDate, card } = input;
  const day = Number(firstDate.slice(8, 10));
  const firstInvoice = card ? invoiceMonthFor(firstDate, card) : null;
  return splitCents(total, count).map((amount, i) => ({
    number: i + 1,
    count,
    amount,
    date: dateIn(shiftMonth(monthOf(firstDate), i), day),
    invoiceMonth: firstInvoice ? shiftMonth(firstInvoice, i) : null,
  }));
}

/** Melhor dia de compra: o fechamento, que já joga a compra para a fatura seguinte. */
export function bestPurchaseWindow(today: IsoDate, card: CardCycle): { closesOn: IsoDate; dueIfBoughtToday: IsoDate; dueIfBoughtAfterClosing: IsoDate } {
  const current = invoicePeriod(openInvoiceMonth(today, card), card);
  const next = invoicePeriod(shiftMonth(current.month, 1), card);
  return { closesOn: current.closesOn, dueIfBoughtToday: current.dueOn, dueIfBoughtAfterClosing: next.dueOn };
}

export const daysUntilClosing = (today: IsoDate, card: CardCycle): number => {
  const { closesOn } = invoicePeriod(openInvoiceMonth(today, card), card);
  let days = 0;
  for (let d = today; d < closesOn; d = addDays(d, 1)) days++;
  return days;
};
