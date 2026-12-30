"use server";

import { z } from "zod";
import * as s from "../schemas";
import * as categories from "../services/categories";
import * as goals from "../services/goals";
import * as imports from "../services/imports";
import * as investments from "../services/investments";
import * as recurring from "../services/recurring";
import * as transactions from "../services/transactions";
import * as wallets from "../services/wallets";
import { action } from "./run";

const withId = <T extends z.ZodType>(input: T) => z.object({ id: s.id.nullable(), input });
const only = z.object({ id: s.id });
const occurrence = z.object({ recurringId: s.id, date: s.date });

/* Transações */
export const saveTransaction = action(withId(s.transactionInput), async (ctx, { id, input }) => {
  if (!id) return transactions.createTransaction(ctx, input);
  await transactions.updateTransaction(ctx, id, input);
  return [id];
});
export const deleteTransaction = action(only.extend({ scope: z.enum(["one", "following", "all"]) }), (ctx, { id, scope }) => transactions.deleteTransaction(ctx, id, scope));
export const restoreTransactions = action(z.array(s.snapshot).max(200), (ctx, rows) => transactions.restoreTransactions(ctx, rows));
export const setPaid = action(only.extend({ paid: z.boolean(), date: s.date.optional() }), (ctx, { id, paid, date }) => transactions.setPaid(ctx, id, paid, date));
export const saveTransfer = action(withId(s.transferInput), (ctx, { id, input }) => transactions.saveTransfer(ctx, id, input));
export const settleAll = action(z.object({ keys: z.array(z.string().max(80)).min(1).max(2000) }), (ctx, { keys }) => transactions.settleAll(ctx, keys));
export const unsettle = action(z.object({ paid: z.array(s.id).max(2000), confirmed: z.array(s.id).max(2000) }), (ctx, settled) => transactions.unsettle(ctx, settled));

/* Fixos */
export const saveRecurring = action(withId(s.recurringInput), async (ctx, { id, input }) => {
  if (!id) return recurring.createRecurring(ctx, input);
  await recurring.updateRecurring(ctx, id, input);
  return id;
});
export const pauseRecurring = action(only.extend({ paused: z.boolean() }), (ctx, { id, paused }) => recurring.setRecurringPaused(ctx, id, paused));
export const deleteRecurring = action(only, (ctx, { id }) => recurring.deleteRecurring(ctx, id));
export const confirmOccurrence = action(occurrence.extend({ amount: s.amount.nullable(), paidOn: s.date.nullable() }), (ctx, input) => transactions.confirmOccurrence(ctx, input));
export const unconfirmOccurrence = action(only, (ctx, { id }) => transactions.unconfirmOccurrence(ctx, id));
export const skipOccurrence = action(occurrence, (ctx, { recurringId, date }) => transactions.skipOccurrence(ctx, recurringId, date));
export const unskipOccurrence = action(occurrence, (ctx, { recurringId, date }) => transactions.unskipOccurrence(ctx, recurringId, date));

/* Contas e categorias */
export const saveWallet = action(withId(s.walletInput), (ctx, { id, input }) => wallets.saveWallet(ctx, id, input));
export const removeWallet = action(only, (ctx, { id }) => wallets.removeWallet(ctx, id));
export const restoreWallet = action(only, (ctx, { id }) => wallets.restoreWallet(ctx, id));
export const saveCategory = action(withId(s.categoryInput), (ctx, { id, input }) => categories.saveCategory(ctx, id, input));
export const removeCategory = action(only.extend({ moveTo: s.id.nullable() }), (ctx, { id, moveTo }) => categories.removeCategory(ctx, id, moveTo));
export const setBudget = action(only.extend({ budget: s.amount.nullable() }), (ctx, { id, budget }) => categories.setBudget(ctx, id, budget));

/* Metas */
export const saveGoal = action(withId(s.goalInput), (ctx, { id, input }) => goals.saveGoal(ctx, id, input));
export const deleteGoal = action(only, (ctx, { id }) => goals.deleteGoal(ctx, id));
export const addGoalEntry = action(only.extend({ amount: s.signedAmount.refine((v) => v !== 0, "Diga o valor."), date: s.date }), (ctx, { id, amount, date }) => goals.addGoalEntry(ctx, id, amount, date));
export const deleteGoalEntry = action(only, (ctx, { id }) => goals.deleteGoalEntry(ctx, id));

/* Investimentos */
export const saveInvestment = action(withId(s.investmentInput), (ctx, { id, input }) => investments.saveInvestment(ctx, id, input));
export const deleteInvestment = action(only, (ctx, { id }) => investments.deleteInvestment(ctx, id));
export const addInvestmentEntry = action(only.extend({ entry: s.investmentEntryInput }), (ctx, { id, entry }) => investments.addInvestmentEntry(ctx, id, entry));
export const deleteInvestmentEntry = action(only, (ctx, { id }) => investments.deleteInvestmentEntry(ctx, id));

/* Extratos */
export const previewImport = action(s.importPreviewInput, (ctx, { walletId, rows }) => imports.previewImport(ctx, walletId, rows));
export const importRows = action(s.importInput, (ctx, { walletId, rows, invoiceMonth }) => imports.importRows(ctx, walletId, rows, invoiceMonth));
export const undoImport = action(z.object({ ids: z.array(s.id).max(s.MAX_IMPORT) }), (ctx, { ids }) => imports.undoImport(ctx, ids));
