"use client";

import { toast } from "sonner";
import type { LedgerEntry } from "@/domain/types";
import {
  confirmOccurrence, deleteTransaction, restoreTransactions, setPaid, skipOccurrence, unconfirmOccurrence, unskipOccurrence,
} from "@/server/actions/finance";
import type { DeleteScope } from "@/server/services/transactions";
import { useRun } from "../use-save";

/** O que dá para fazer com um lançamento. Tudo que muda alguma coisa tem "Desfazer". */
export function useEntryActions() {
  const { run, pending } = useRun();
  const undo = (label: string, task: Parameters<typeof run>[0]) => toast(label, { action: { label: "Desfazer", onClick: () => run(task) } });

  return {
    pending,
    pay(entry: LedgerEntry, options: { amount?: number; paidOn?: string; done?: () => void } = {}) {
      const label = entry.onCard ? "Lançado no cartão" : entry.kind === "investment" ? "Aplicação confirmada" : entry.kind === "income" ? "Recebimento confirmado" : "Pagamento confirmado";
      if (entry.transactionId) {
        const id = entry.transactionId;
        return run(() => setPaid({ id, paid: true }), () => {
          options.done?.();
          undo(label, () => setPaid({ id, paid: false }));
        });
      }
      run(
        () => confirmOccurrence({ recurringId: entry.recurringId!, date: entry.occurrenceDate!, amount: options.amount ?? null, paidOn: options.paidOn ?? null }),
        (id) => {
          options.done?.();
          undo(label, () => unconfirmOccurrence({ id }));
        },
      );
    },
    reopen(entry: LedgerEntry) {
      const id = (entry.transactionId ?? entry.depositId)!;
      if (entry.recurringId) run(() => unconfirmOccurrence({ id }), () => toast("Voltou para pendente"));
      else run(() => setPaid({ id, paid: false }), () => undo("Voltou para pendente", () => setPaid({ id, paid: true })));
    },
    skip(entry: LedgerEntry) {
      const input = { recurringId: entry.recurringId!, date: entry.occurrenceDate! };
      run(() => skipOccurrence(input), () => undo("Desta vez não conta", () => unskipOccurrence(input)));
    },
    removeById(id: string, label: string) {
      run(() => deleteTransaction({ id, scope: "one" }), (rows) => undo(label, () => restoreTransactions(rows)));
    },
    remove(entry: LedgerEntry, scope: DeleteScope = "one") {
      run(
        () => deleteTransaction({ id: entry.transactionId!, scope }),
        (rows) => undo(rows.length > 1 ? `${rows.length} parcelas excluídas` : "Transação excluída", () => restoreTransactions(rows)),
      );
    },
  };
}
