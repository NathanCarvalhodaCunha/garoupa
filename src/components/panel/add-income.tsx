"use client";

import { openWindow } from "../entry/store";
import { Button } from "../ui/controls";

/** Abre "Nova transação" já como receita. */
export const AddIncome = ({ date }: { date?: string }) => (
  <Button look="quiet" onClick={() => openWindow({ type: "new", draft: { kind: "income", date } })}>Anotar receita</Button>
);
