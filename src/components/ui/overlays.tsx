"use client";

import { Dialog as RadixDialog, DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";
import { DotsThreeIcon, XIcon, type Icon } from "../icons";
import { cx } from "./basics";
import { Button, IconButton } from "./controls";

/** Janela central no computador; no celular sobe do rodapé, perto do polegar. */
export function Dialog({ open, onOpenChange, title, description, children, wide }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: ReactNode; children: ReactNode; wide?: boolean;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-(--veil) data-[state=open]:animate-[appear_160ms_ease-out]" />
        <RadixDialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cx(
            "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-sheet bg-surface shadow-[0_-8px_40px_rgb(3_12_18/0.25)] outline-none data-[state=open]:animate-[rise_280ms_var(--ease-out)]",
            "md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[88dvh] md:w-full md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-sheet md:data-[state=open]:animate-[appear_160ms_ease-out]",
            wide ? "md:max-w-3xl" : "md:max-w-lg",
          )}
        >
          <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
            <div className="min-w-0">
              <RadixDialog.Title className="text-xl">{title}</RadixDialog.Title>
              {description && <RadixDialog.Description className="mt-1 text-sm text-ink-2">{description}</RadixDialog.Description>}
            </div>
            <RadixDialog.Close asChild>
              <IconButton label="Fechar" className="-mt-1.5 -mr-2"><XIcon size={20} /></IconButton>
            </RadixDialog.Close>
          </header>
          {/* Com barra de botões, o espaço de baixo é dela: sobrando aqui, o conteúdo rolado apareceria por trás. */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-(--sheet-end) [--sheet-end:max(1.25rem,env(safe-area-inset-bottom,0px))] has-data-actions:pb-0">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** Botões no fim de um formulário em janela. Ficam visíveis mesmo com o conteúdo rolando. */
export const DialogActions = ({ children }: { children: ReactNode }) => (
  <div data-actions className="sticky bottom-0 z-10 -mx-5 mt-5 flex flex-wrap-reverse items-center justify-end gap-2 border-t border-line bg-surface px-5 pt-3 pb-(--sheet-end)">{children}</div>
);

export function Confirm({ open, onOpenChange, title, children, action, onConfirm, pending, tone = "danger" }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; children: ReactNode; action: string; onConfirm: () => void; pending?: boolean; tone?: "danger" | "primary";
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}>
      <div className="text-ink-2">{children}</div>
      <DialogActions>
        <Button look="plain" onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button look={tone} pending={pending} onClick={onConfirm}>{action}</Button>
      </DialogActions>
    </Dialog>
  );
}

export type MenuItem = { label: string; icon?: Icon; onSelect: () => void; danger?: boolean } | "separator";

const itemClass = "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 text-sm outline-none data-highlighted:bg-well md:pointer-fine:min-h-9";

export function Menu({ label, items, children }: { label: string; items: MenuItem[]; children?: ReactNode }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{children ?? <IconButton label={label} className="max-sm:-mr-2.5"><DotsThreeIcon size={22} weight="bold" /></IconButton>}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={12} className="z-50 min-w-52 rounded-panel border border-line bg-surface p-1.5 shadow-[0_10px_34px_rgb(3_12_18/0.22)] data-[state=open]:animate-[appear_120ms_ease-out]">
          {items.map((item, index) =>
            item === "separator" ? (
              <DropdownMenu.Separator key={index} className="my-1 h-px bg-line" />
            ) : (
              <DropdownMenu.Item key={item.label} onSelect={item.onSelect} className={cx(itemClass, item.danger && "text-danger")}>
                {item.icon && <item.icon size={18} aria-hidden />}
                {item.label}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
