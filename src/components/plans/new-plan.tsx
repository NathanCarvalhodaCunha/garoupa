"use client";

import { openWindow } from "../entry/store";
import { PlusIcon } from "../icons";
import { Button } from "../ui/controls";

export const NewPlan = ({ look }: { look?: "primary" | "quiet" }) => (
  <Button look={look} onClick={() => openWindow({ type: "new", draft: { kind: "expense", installments: 2 } })}><PlusIcon size={17} weight="bold" aria-hidden />Compra parcelada</Button>
);
