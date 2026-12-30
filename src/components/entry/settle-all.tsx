"use client";

import { useState } from "react";
import { toast } from "sonner";
import { settleAll, unsettle } from "@/server/actions/finance";
import { Button } from "../ui/controls";
import { Confirm } from "../ui/overlays";
import { useRun } from "../use-save";

export function SettleAll({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useRun();
  return (
    <>
      <Button look="quiet" size="sm" onClick={() => setOpen(true)}>Confirmar as {count} vencidas</Button>
      <Confirm
        open={open} onOpenChange={setOpen} title="Confirmar tudo que já venceu?" action={`Confirmar as ${count}`} tone="primary" pending={pending}
        onConfirm={() => run(() => settleAll({}), (settled) => {
          setOpen(false);
          toast("Tudo em dia", { action: { label: "Desfazer", onClick: () => run(() => unsettle(settled)) } });
        })}
      >
        <p>Cada uma entra como paga, recebida ou aplicada no dia em que vencia, com o valor previsto. É um bom atalho para quem pagou tudo e só não anotou.</p>
      </Confirm>
    </>
  );
}
