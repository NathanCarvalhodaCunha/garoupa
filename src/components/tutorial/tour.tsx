"use client";

import { usePathname, useRouter } from "next/navigation";
import { Dialog as RadixDialog } from "radix-ui";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { beginTutorial, endTutorial } from "@/server/actions/account";
import { Rosette, WHOLE } from "../brand/rosette";
import type { Book } from "../entry/book";
import { EntryForm } from "../entry/entry-form";
import { CaretDownIcon, XIcon } from "../icons";
import { cx } from "../ui/basics";
import { Button, IconButton } from "../ui/controls";
import { Dialog, DialogActions } from "../ui/overlays";
import { useRun } from "../use-save";
import { isOnScreen, spotlight } from "./spotlight";
import { firstOf, PARTS, STEPS } from "./steps";
import { showTutorial, typed, type View } from "./store";
import type { TutorialProps } from "./tutorial";

const close = () => showTutorial({ at: "closed" });
const showStep = (step: number, back = false) => showTutorial({ at: "step", step, back });

/** Estas telas têm lugar próprio na barra do celular. As outras ficam em "Mais". */
const IN_BAR = ["/painel", "/transacoes", "/fixos"];

export default function Tour({ view, first, sample, untouched, name, book }: TutorialProps & { view: View }) {
  const { run, pending } = useRun();
  const router = useRouter();

  const finish = (clear: boolean) => {
    if (!first && !clear) return close();
    run(() => endTutorial({ clear }), () => {
      close();
      if (clear) router.push("/painel");
      toast(clear ? "Tudo limpo. Agora é com você." : "O tutorial fica no menu da sua conta.");
    });
  };
  // Sem o exemplo não há o que decidir na saída: a conta já é da pessoa.
  const leave = (from?: number) => (sample ? showTutorial({ at: "end", from }) : finish(false));

  if (view.at === "welcome") return <Welcome name={name} example={sample || untouched} sample={sample} skipping={pending} onSkip={() => finish(false)} />;
  if (view.at === "parts") return <Parts from={view.from} sample={sample} />;
  if (view.at === "end") return <Farewell from={view.from} pending={pending} onFinish={finish} />;
  return view.at === "step" && STEPS[view.step] ? <Steps index={view.step} back={view.back} book={book} onLeave={leave} /> : null;
}

/** Prepara a conta e abre um passo. As telas com o exemplo chegam logo depois da resposta, e o passo espera por elas. */
function useBegin(sample: boolean) {
  const { run, pending } = useRun();
  const [ready, setReady] = useState<{ step: number; sample: boolean } | null>(null);
  useEffect(() => {
    if (ready?.sample === sample) showStep(ready.step);
  }, [ready, sample]);
  return { starting: pending || ready !== null, begin: (step: number) => run(() => beginTutorial({}), (result) => setReady({ step, ...result })) };
}

function Welcome({ name, example, sample, skipping, onSkip }: { name: string; example: boolean; sample: boolean; skipping: boolean; onSkip: () => void }) {
  const { begin, starting } = useBegin(sample);
  return (
    <Moment
      title={`Boas-vindas, ${name}`} onClose={onSkip}
      actions={
        <>
          <Button pending={starting} disabled={skipping} onClick={() => begin(0)}>{starting ? "Preparando…" : "Começar o tutorial"}</Button>
          <Button look="plain" pending={skipping} disabled={starting} onClick={onSkip}>Pular</Button>
        </>
      }
    >
      <p>Este tutorial passa por todas as telas do Garoupa e mostra para que serve cada uma. São {PARTS.length} partes, em uns cinco minutos.</p>
      {example && <p>As telas aparecem com os números de uma pessoa que não existe. No fim, eles saem e a conta fica pronta para os seus.</p>}
    </Moment>
  );
}

/** A lista de partes. `from` é o passo de quem a abriu no meio do tutorial, com a conta já preparada. */
function Parts({ from, sample }: { from?: number; sample: boolean }) {
  const { begin, starting } = useBegin(sample);
  const midway = from !== undefined;
  const back = () => (midway ? showStep(from) : close());
  const open = midway ? showStep : begin;
  return (
    <Dialog open onOpenChange={back} title="Tutorial" description="Veja tudo do começo ou vá direto à parte que interessa.">
      <ul className="grid grid-cols-2 gap-2">
        {PARTS.map((part, index) => (
          <li key={part.name}>
            <button
              type="button" disabled={starting} onClick={() => open(firstOf(index))} aria-current={midway && STEPS[from].part === index ? "step" : undefined}
              className="flex min-h-13 w-full items-center gap-3 rounded-control bg-well px-3 py-1.5 text-left leading-tight font-semibold aria-[current]:outline-2 aria-[current]:outline-accent"
            >
              <part.icon size={21} className="shrink-0 text-accent" aria-hidden />
              <span className="min-w-0">{part.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {!midway && <p className="mt-4 text-sm text-ink-2">Se a sua conta ainda estiver vazia, as telas aparecem com um exemplo, que dá para apagar no fim.</p>}
      <DialogActions>
        <Button look="plain" onClick={back}>{midway ? "Voltar" : "Fechar"}</Button>
        <Button pending={starting} onClick={() => open(0)}>{starting ? "Preparando…" : midway ? "Voltar ao começo" : "Ver tudo"}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** A despedida, para quem viu com o exemplo. `from` é o passo de quem saiu antes do fim. */
function Farewell({ from, pending, onFinish }: { from?: number; pending: boolean; onFinish: (clear: boolean) => void }) {
  const early = from !== undefined;
  return (
    <Moment
      title={early ? "Sair do tutorial?" : "Agora é com você"} onClose={() => onFinish(false)}
      actions={
        <>
          <Button pending={pending} onClick={() => onFinish(true)}>{pending ? "Salvando…" : "Apagar o exemplo e começar"}</Button>
          <Button look="quiet" disabled={pending} onClick={() => onFinish(false)}>Ficar com o exemplo</Button>
          {early && <Button look="plain" disabled={pending} onClick={() => showStep(from)}>Voltar ao tutorial</Button>}
        </>
      }
    >
      {early
        ? <p>Ele fica no menu da sua conta, e dá para voltar direto à parte que faltou.</p>
        : <p>Sem o exemplo, o Painel mostra por onde começar: o saldo de hoje, o que se repete todo mês e o primeiro gasto.</p>}
      <p>Apagar o exemplo limpa tudo que está nesta conta agora, inclusive o que tiver sido anotado junto com ele.</p>
    </Moment>
  );
}

/** A abertura e a despedida: o círculo da garoupa de um lado, a conversa do outro. */
function Moment({ title, children, actions, onClose }: { title: string; children: ReactNode; actions: ReactNode; onClose: () => void }) {
  return (
    <RadixDialog.Root open onOpenChange={onClose}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-[appear_160ms_ease-out] bg-(--veil)" />
        <RadixDialog.Content
          aria-describedby={undefined} onInteractOutside={(event) => event.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[94dvh] animate-[rise_280ms_var(--ease-out)] overflow-y-auto overscroll-contain rounded-t-sheet bg-surface shadow-[0_-8px_40px_rgb(3_12_18/0.25)] outline-none md:inset-auto md:top-1/2 md:left-1/2 md:grid md:w-[min(100vw-3rem,50rem)] md:-translate-1/2 md:animate-[appear_160ms_ease-out] md:grid-cols-[18rem_minmax(0,1fr)] md:rounded-sheet"
        >
          <div className="hundred grid place-items-center py-6 md:py-12 max-md:[@media(max-height:42rem)]:py-3"><Rosette parts={WHOLE} className="w-36 md:w-52 max-md:[@media(max-height:42rem)]:w-16" /></div>
          <div className="flex flex-col px-5 pt-6 sm:px-7 md:justify-center md:p-9">
            <RadixDialog.Title className="text-2xl">{title}</RadixDialog.Title>
            <div className="mt-3 space-y-3 text-ink-2">{children}</div>
            <div className="flex flex-wrap gap-2 bg-surface pt-6 max-md:sticky max-md:bottom-0 max-md:flex-col max-md:pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">{actions}</div>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** Os passos, por cima da tela de verdade: ela escurece, e só o assunto do passo fica aceso. */
function Steps({ index, back, book, onLeave }: { index: number; back?: boolean; book: Book; onLeave: (from?: number) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const card = useRef<HTMLDivElement>(null);
  const veil = useRef<SVGPathElement>(null);
  const ring = useRef<SVGRectElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const light = useRef<ReturnType<typeof spotlight>>(null);
  const step = STEPS[index];
  const part = PARTS[step.part];

  const go = (by: 1 | -1) => {
    let to = index + by;
    // Com a tela aberta já dá para saber o que falta nela. Se ela ainda está chegando, quem descobre é o destaque.
    if (isOnScreen(step.mark)) while (STEPS[to]?.optional && STEPS[to].href === step.href && !isOnScreen(STEPS[to].mark)) to += by;
    if (to >= STEPS.length) onLeave();
    else if (to >= 0) showStep(to, by < 0);
  };
  const skip = useRef(() => {});
  useEffect(() => { skip.current = () => go(back ? -1 : 1); });

  useEffect(() => {
    // Os últimos quadros da página também precisam subir até ficar acima do cartão (globals.css).
    document.documentElement.dataset.tutorialOpen = "";
    const spot = spotlight({ card: card.current!, veil: veil.current!, ring: ring.current! });
    light.current = spot;
    return () => {
      spot.stop();
      delete document.documentElement.dataset.tutorialOpen;
    };
  }, []);

  useEffect(() => light.current?.aim({ mark: step.mark, path: step.href, overMenu: step.form, onAbsent: step.optional ? () => skip.current() : undefined }), [step]);

  // A tela acompanha o passo e, se a pessoa usar o "voltar" do navegador, o passo acompanha a tela.
  const asked = useRef<string | null>(null);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const addressChanged = previous.current === step.href;
    previous.current = step.href;
    if (pathname === step.href) {
      asked.current = null;
    } else if (!addressChanged) {
      asked.current = step.href;
      router.replace(step.href);
    } else if (asked.current !== step.href) {
      const here = STEPS.findIndex(({ href }) => href === pathname);
      if (here < 0) close();
      else showStep(here);
    }
  }, [pathname, step.href, router]);

  useEffect(() => {
    const following = PARTS[step.part + 1];
    if (following) router.prefetch(following.href);
  }, [step.part, router]);

  useEffect(() => {
    const phrase = step.types;
    if (!phrase) return;
    let letters = matchMedia("(prefers-reduced-motion: reduce)").matches ? phrase.length : 0;
    typed.set(phrase.slice(0, letters));
    // Os primeiros instantes são do destaque, que ainda está chegando ao campo.
    let wait = 10;
    const timer = setInterval(() => {
      if (wait-- > 0) return;
      typed.set(phrase.slice(0, ++letters));
      if (letters >= phrase.length) clearInterval(timer);
    }, 50);
    return () => {
      clearInterval(timer);
      typed.set(null);
    };
  }, [step.types]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") go(1);
    if (event.key === "ArrowLeft") go(-1);
  };
  const progress = (index + 1) / STEPS.length;

  return (
    <>
      {step.form && createPortal(<FormSample book={book} />, document.body)}
      <RadixDialog.Root open onOpenChange={() => onLeave(index)}>
        <RadixDialog.Portal>
          <svg aria-hidden className="no-print pointer-events-none fixed inset-0 z-60 size-full overflow-visible">
            <path ref={veil} fillRule="evenodd" className="fill-(--tutorial-veil)" />
            <rect ref={ring} fill="none" strokeWidth={2.5} className="stroke-[#6fc3e4]" />
          </svg>
          <RadixDialog.Content
            ref={card} onKeyDown={onKeyDown} onInteractOutside={(event) => event.preventDefault()}
            onOpenAutoFocus={(event) => { event.preventDefault(); next.current?.focus({ preventScroll: true }); }}
            className="no-print fixed top-0 left-0 z-61 w-[min(100vw-1.25rem,28rem)] animate-[appear_200ms_ease-out] rounded-sheet bg-surface p-4 shadow-[0_18px_50px_rgb(3_12_18/0.38)] outline-none data-[docked=false]:w-90 data-[docked=false]:p-5 data-[docked=false]:data-placed:transition-transform data-[docked=false]:data-placed:duration-450 data-[docked=false]:data-placed:ease-out [@media(max-height:32rem)]:w-80"
          >
            <div className="flex items-center gap-3">
              <Rosette note="garoupa" className="-my-1 w-12 shrink-0" parts={[{ ink: "free", share: progress }, { ink: "gone", share: 1 - progress }]} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="leading-tight font-semibold">{part.name}{!IN_BAR.includes(part.href) && <span className="font-normal text-ink-2 lg:hidden">, em “Mais”</span>}</p>
                <button type="button" className="tap flex items-center gap-1 rounded-control text-ink-2 hover:text-ink" onClick={() => showTutorial({ at: "parts", from: index })}>
                  Parte {step.part + 1} de {PARTS.length}<CaretDownIcon size={12} weight="bold" aria-hidden />
                </button>
              </div>
              <IconButton label="Sair do tutorial" className="-mr-2" onClick={() => onLeave(index)}><XIcon size={20} /></IconButton>
            </div>
            <div aria-live="polite" className="mt-3">
              <div key={step.mark} className="animate-[appear_260ms_ease-out]">
                <RadixDialog.Title className="text-lg">{step.title}</RadixDialog.Title>
                <RadixDialog.Description className={cx("mt-1", step.small && "max-lg:hidden")}>{step.text}</RadixDialog.Description>
                {step.small && <p className="mt-1 lg:hidden">{step.small}</p>}
              </div>
            </div>
            <div className="mt-4 flex justify-between gap-2">
              <Button look="plain" className={cx("-ml-2", index === 0 && "invisible")} onClick={() => go(-1)}>Voltar</Button>
              <Button ref={next} onClick={() => go(1)}>{index === STEPS.length - 1 ? "Concluir" : "Próximo"}</Button>
            </div>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>
    </>
  );
}

/** O formulário de verdade, só para olhar: nada nele responde nem é gravado. */
const FormSample = ({ book }: { book: Book }) => (
  <div inert>
    <div className="fixed inset-0 z-54 bg-(--veil)" />
    <div className="absolute top-20 left-1/2 z-55 w-[min(100vw-1.25rem,32rem)] -translate-x-1/2 rounded-sheet bg-surface px-5 py-5 lg:left-76 lg:translate-x-0">
      <p className="mb-4 text-xl font-bold [font-stretch:112%]">Nova transação</p>
      <EntryForm book={book} draft={{ kind: "expense", description: "Mercado", amount: 8250 }} onDone={() => {}} />
    </div>
  </div>
);
