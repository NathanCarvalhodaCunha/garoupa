"use client";

import { useState } from "react";
import { toast } from "sonner";
import { savePreferences, startOver, startSample } from "@/server/actions/account";
import type { FirstStep } from "@/server/services/preferences";
import { openWindow } from "../entry/store";
import { openTutorial } from "../tutorial/store";
import { Button, ButtonLink } from "../ui/controls";
import { Confirm } from "../ui/overlays";
import { useRun } from "../use-save";

const LEAD = ["Falta uma coisa para o painel ficar útil.", "Faltam duas coisas para o painel ficar útil. A ordem não importa.", "Três coisas deixam o painel útil. A ordem não importa."];

/** Cada passo sai quando é feito, ou todos se a pessoa esconder. Quem dá as boas-vindas é o tutorial, no primeiro acesso. */
export function Welcome({ steps, untouched }: { steps: FirstStep[]; untouched: boolean }) {
  const { run, pending } = useRun();
  return (
    <section className="mb-6 rounded-panel bg-surface p-5 sm:p-6">
      <h2 className="text-xl">Por onde começar</h2>
      <p className="mt-1 max-w-[62ch] text-ink-2">{LEAD[steps.length - 1]}</p>
      <ul className="mt-4 grid gap-4 md:grid-cols-3">
        {steps.includes("balance") && <li className="flex flex-col items-start gap-2"><p className="font-semibold">Diga quanto tem na conta</p><p className="text-sm text-ink-2">O saldo de hoje, para os números partirem do lugar certo.</p><ButtonLink href="/contas" look="quiet" size="sm" className="mt-auto">Ajustar saldo</ButtonLink></li>}
        {steps.includes("fixed") && <li className="flex flex-col items-start gap-2"><p className="font-semibold">Cadastre o que se repete</p><p className="text-sm text-ink-2">Salário, aluguel, internet, assinaturas.</p><ButtonLink href="/fixos" look="quiet" size="sm" className="mt-auto">Adicionar fixos</ButtonLink></li>}
        {steps.includes("entry") && <li className="flex flex-col items-start gap-2"><p className="font-semibold">Anote um gasto</p><p className="text-sm text-ink-2">Ou traga o extrato do banco em OFX ou CSV.</p><Button look="quiet" size="sm" className="mt-auto" onClick={() => openWindow({ type: "new" })}>Nova transação</Button></li>}
      </ul>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
        {untouched && <Button pending={pending} onClick={() => run(() => startSample({}), () => toast("Exemplo carregado. Mexa à vontade."))}>{pending ? "Preparando…" : "Ver com dados de exemplo"}</Button>}
        <Button look="quiet" disabled={pending} onClick={openTutorial}>Ver o tutorial</Button>
        <Button look="plain" disabled={pending} onClick={() => run(() => savePreferences({ onboarded: true }))}>Esconder estas dicas</Button>
      </div>
    </section>
  );
}

export function SampleNotice() {
  const [open, setOpen] = useState(false);
  const { run, pending } = useRun();
  return (
    <>
      <p className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control bg-well px-4 py-2.5 text-sm">
        <span>Estes são dados de exemplo, de uma pessoa que não existe.</span>
        <button type="button" className="link tap" onClick={() => setOpen(true)}>Apagar e começar com os meus</button>
      </p>
      <Confirm open={open} onOpenChange={setOpen} title="Começar com os seus dados?" action="Apagar o exemplo" pending={pending} onConfirm={() => run(() => startOver({}), () => { setOpen(false); toast("Tudo limpo. Agora é com você."); })}>
        <p>Todas as transações, contas, fixos, metas e investimentos desta conta serão apagados, inclusive o que você adicionou por cima do exemplo.</p>
      </Confirm>
    </>
  );
}
