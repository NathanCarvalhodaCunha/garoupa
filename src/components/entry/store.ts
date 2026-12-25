"use client";

import { useSyncExternalStore } from "react";
import type { Cents } from "@/domain/money";
import type { LedgerEntry, Method, TransactionKind } from "@/domain/types";
import type { TransferView } from "@/server/services/transactions";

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

let current: Window | null = null;
const listeners = new Set<() => void>();

/** Abre a janela de lançamento de qualquer lugar da tela, sem passar propriedades por toda a árvore. */
export function openWindow(next: Window | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

export const useWindow = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
