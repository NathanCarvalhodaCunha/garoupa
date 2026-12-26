"use client";

import type { Cents } from "@/domain/money";
import type { LedgerEntry, Method, TransactionKind } from "@/domain/types";
import type { TransferView } from "@/server/services/transactions";
import { sharedState } from "../shared-state";

export interface Draft {
  kind: TransactionKind;
  description: string;
  amount: Cents | null;
  date: string;
  walletId: string | null;
  toWalletId: string | null;
  categoryId: string | null;
  method: Method;
  installments: number;
  invoiceMonth: string | null;
}

export type Window =
  | { type: "new"; draft?: Partial<Draft> }
  | { type: "edit"; entry: LedgerEntry }
  | { type: "transfer"; transfer: TransferView }
  | { type: "pay"; entry: LedgerEntry }
  | { type: "command" };

const current = sharedState<Window | null>(null);

/** Abre a janela de lançamento de qualquer lugar da tela. */
export const openWindow = current.set;
export const useWindow = current.use;
