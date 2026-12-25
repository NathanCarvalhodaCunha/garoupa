import "server-only";
import { cache } from "react";
import { isMonthKey, monthOf, type MonthKey } from "@/domain/dates";
import type { Book } from "@/components/entry/book";
import type { Names } from "@/components/entry/entry-list";
import { listCategories } from "./services/categories";
import { categoryHistory } from "./services/transactions";
import { listWallets } from "./services/wallets";
import { getCtx } from "./session";

export const getWallets = cache(async () => listWallets(await getCtx()));
export const getCategories = cache(async () => listCategories(await getCtx()));

/** Dados que as janelas de lançamento usam em qualquer tela. */
export const getBook = cache(async (): Promise<Book> => {
  const ctx = await getCtx();
  const [wallets, categories, history] = await Promise.all([getWallets(), getCategories(), categoryHistory(ctx)]);
  return { today: ctx.today, wallets, categories, learned: [...history].slice(0, 500) };
});

/** Nomes para mostrar nas listas, inclusive do que já foi arquivado. */
export const getNames = cache(async (): Promise<Names> => {
  const ctx = await getCtx();
  const [wallets, categories] = await Promise.all([listWallets(ctx, { archived: true }), listCategories(ctx, { archived: true })]);
  return {
    wallets: Object.fromEntries(wallets.map((w) => [w.id, w.name])),
    categories: Object.fromEntries(categories.map((c) => [c.id, { name: c.name, icon: c.icon, color: c.color }])),
  };
});

type Param = string | string[] | undefined;
export const one = (value: Param): string | undefined => (Array.isArray(value) ? value[0] : value);

export function monthParam(value: Param, today: string): MonthKey {
  const month = one(value);
  return month && isMonthKey(month) ? month : monthOf(today);
}
