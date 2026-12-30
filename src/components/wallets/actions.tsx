"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { Cents } from "@/domain/money";
import type { WalletKind } from "@/domain/types";
import { removeWallet, restoreWallet } from "@/server/actions/finance";
import type { WalletView } from "@/server/services/wallets";
import { openWindow } from "../entry/store";
import { ArrowsLeftRightIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "../icons";
import { Button } from "../ui/controls";
import { Confirm, Dialog, Menu } from "../ui/overlays";
import { useRun } from "../use-save";
import { WalletForm } from "./wallet-form";

export function NewWallet({ kind = "checking", label = "Nova conta", look }: { kind?: WalletKind; label?: string; look?: "primary" | "quiet" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} onClick={() => setOpen(true)}><PlusIcon size={17} weight="bold" aria-hidden />{label}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={kind === "credit_card" ? "Novo cartão" : "Nova conta"}><WalletForm kind={kind} onDone={() => setOpen(false)} /></Dialog>
    </>
  );
}

export const TransferButton = () => (
  <Button look="quiet" onClick={() => openWindow({ type: "new", draft: { kind: "transfer" } })}><ArrowsLeftRightIcon size={18} aria-hidden className="max-[22rem]:hidden" />Transferir</Button>
);

export const PayInvoice = ({ cardId, amount, month, from, small }: { cardId: string; amount: Cents; month: string; from: string | null; small?: boolean }) => (
  <Button size={small ? "sm" : "md"} onClick={() => openWindow({ type: "new", draft: { kind: "transfer", walletId: from, toWalletId: cardId, amount, invoiceMonth: month } })}>Pagar fatura</Button>
);

export function EditWallet({ wallet, label }: { wallet: WalletView; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="quiet" onClick={() => setOpen(true)}>{label}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={wallet.card ? "Editar cartão" : "Editar conta"}><WalletForm wallet={wallet} onDone={() => setOpen(false)} /></Dialog>
    </>
  );
}

export function WalletMenu({ wallet, leave }: { wallet: WalletView; leave?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { run, pending } = useRun();
  const card = Boolean(wallet.card);
  const undo = () => run(() => restoreWallet({ id: wallet.id }), () => toast(card ? "Cartão restaurado" : "Conta restaurada"));
  return (
    <>
      <Menu
        label={`Opções de ${wallet.name}`}
        items={[
          { label: card ? "Editar cartão" : "Editar ou ajustar saldo", icon: PencilSimpleIcon, onSelect: () => setEditing(true) },
          "separator",
          { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => setRemoving(true) },
        ]}
      />
      <Dialog open={editing} onOpenChange={setEditing} title={card ? "Editar cartão" : "Editar conta"}><WalletForm wallet={wallet} onDone={() => setEditing(false)} /></Dialog>
      <Confirm
        open={removing} onOpenChange={setRemoving} title={`Excluir ${wallet.name}?`} action="Excluir" pending={pending}
        onConfirm={() => run(() => removeWallet({ id: wallet.id }), (result) => {
          setRemoving(false);
          if (result === "archived") toast(card ? "Cartão arquivado" : "Conta arquivada", { action: { label: "Desfazer", onClick: undo } });
          else toast(card ? "Cartão excluído" : "Conta excluída");
          if (leave) router.push("/contas");
        })}
      >
        <p>
          {card
            ? "Se já houver compras, ele só é arquivado: some das telas, o histórico continua e dá para trazer de volta. Se houver fixos ligados a ele, mude-os antes."
            : "Se já houver transações, ela só é arquivada: some das telas, o histórico continua e dá para trazer de volta. Se houver fixos ligados a ela, mude-os de conta antes."}
        </p>
      </Confirm>
    </>
  );
}

export function RestoreWallet({ id, name }: { id: string; name: string }) {
  const { run, pending } = useRun();
  return <Button look="quiet" size="sm" pending={pending} onClick={() => run(() => restoreWallet({ id }), () => toast(`${name} voltou`))}>Restaurar</Button>;
}
