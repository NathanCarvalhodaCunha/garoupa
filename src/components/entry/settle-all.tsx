"use client";

import { useState } from "react";
import { toast } from "sonner";
import { plural } from "@/domain/text";
import { settleAll, unsettle } from "@/server/actions/finance";
import { Button } from "../ui/controls";
import { Confirm } from "../ui/overlays";
import { useRun } from "../use-save";

/** Confirma só o que está na lista da tela, com os filtros escolhidos. */
export function SettleAll({ keys }: { keys: string[] }) {
  const count = keys.length;
  const [open, setOpen] = useState(false);
  const { run, pending } = useRun();
  return (
    <>
      <Button look="quiet" size="sm" onClick={() => setOpen(true)}>Confirmar as {count} vencidas</Button>
      <Confirm
        open={open} onOpenChange={setOpen} title={`Confirmar as ${count} vencidas?`} action={`Confirmar as ${count}`} tone="primary" pending={pending}
        onConfirm={() => run(() => settleAll({ keys }), (settled) => {
          setOpen(false);
          toast(plural(settled.paid.length + settled.confirmed.length, "confirmada", "confirmadas"), { action: { label: "Desfazer", onClick: () => run(() => unsettle(settled)) } });
        })}
      >
        <p>Cada uma entra como paga, recebida ou aplicada no dia em que vencia, com o valor previsto. É um bom atalho para quem pagou tudo e só não anotou.</p>
      </Confirm>
    </>
  );
}
