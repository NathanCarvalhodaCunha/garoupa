"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { PASSWORD_MIN, passwordProblem } from "@/domain/password";
import { EyeIcon, EyeSlashIcon } from "../icons";
import { Button, ButtonLink, Field, FormError, IconButton, Input } from "../ui/controls";
import { cx } from "../ui/basics";
import { authCall, type AuthResult } from "./call";

export function PasswordInput(props: ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <Input {...props} type={shown ? "text" : "password"} className={cx("pr-12", props.className)} autoCapitalize="none" spellCheck={false} />
      <IconButton label={shown ? "Esconder senha" : "Mostrar senha"} aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute inset-y-0 right-0.5 my-auto md:pointer-fine:size-9">
        {shown ? <EyeSlashIcon size={20} /> : <EyeIcon size={20} />}
      </IconButton>
    </span>
  );
}

const never = () => () => {};

/**
 * Botão de enviar. Num celular lento a tela aparece segundos antes de responder, e um toque nesse meio-tempo
 * recarregaria a página e apagaria o que a pessoa digitou. Até lá, o botão espera.
 */
function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return <Button type="submit" pending={pending} disabled={!ready} className={cx("w-full", TALL, !ready && "waking")}>{children}</Button>;
}

/** Nas telas de acesso, campos e botões são mais altos que no resto do sistema. */
const TALL = "min-h-12 text-base md:pointer-fine:min-h-12";

// O e-mail já digitado em "Entrar" segue para "Recuperar senha". Fica só na memória: no endereço, ele iria para o histórico e para os registros do servidor.
let typedEmail = "";

const EmailInput = (props: ComponentProps<"input">) => (
  <Input {...props} name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required defaultValue={typedEmail || undefined} className={TALL} />
);

/** O outro caminho: criar conta para quem veio entrar, entrar para quem veio criar conta. */
const Instead = ({ question, href, children }: { question: string; href: string; children: ReactNode }) => (
  <div className="mt-7 border-t border-line pt-5 short:mt-5 short:pt-4">
    <p className="mb-2.5 text-center text-sm text-ink-2">{question}</p>
    <ButtonLink look="quiet" href={href} className={cx("w-full", TALL)}>{children}</ButtonLink>
  </div>
);

/** Junta o que todo formulário de acesso faz: enviar, travar o botão e mostrar o erro. */
function useAccess(send: (data: Record<string, string>) => Promise<AuthResult>, done: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await send(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>);
    if (result.ok) return done();
    setPending(false);
    setError({ message: result.error, code: result.code });
  };
  return { pending, error, onSubmit, again: () => setPending(false) };
}

// Carrega a página de novo de propósito: nada de uma sessão anterior sobrevive na memória.
const go = (path: string) => window.location.assign(path);

export function SignInForm({ next, canSignUp }: { next: string; canSignUp: boolean }) {
  const { pending, error, onSubmit } = useAccess((data) => authCall("/sign-in/email", { email: data.email.trim(), password: data.password }), () => go(next));
  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4" method="post">
        <Field label="E-mail">{(p) => <EmailInput {...p} autoFocus />}</Field>
        <div>
          <Field label="Senha">{(p) => <PasswordInput {...p} name="password" autoComplete="current-password" required className={TALL} />}</Field>
          <Link
            href="/esqueci-senha" className="link ml-auto flex min-h-11 w-fit items-center text-sm"
            onClick={(event) => { typedEmail = String(new FormData(event.currentTarget.closest("form")!).get("email")).trim(); }}
          >
            Esqueci a senha
          </Link>
        </div>
        <FormError>{error?.message}</FormError>
        <Submit pending={pending}>{pending ? "Entrando…" : "Entrar"}</Submit>
      </form>
      {canSignUp && <Instead question="Primeira vez aqui?" href="/cadastrar">Criar conta</Instead>}
    </>
  );
}

export function SignUpForm() {
  // Os campos ficam sem "value" de propósito: com ele, o React apagaria o que foi digitado antes de a página responder.
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const problem = touched ? passwordProblem(password, email) : null;
  const { pending, error, onSubmit } = useAccess(
    async (data) => {
      setEmail(data.email);
      setPassword(data.password);
      setTouched(true);
      const weak = passwordProblem(data.password, data.email);
      if (weak) return { ok: false, error: weak, code: "WEAK_PASSWORD" };
      return authCall("/sign-up/email", { name: data.name, email: data.email.trim(), password: data.password });
    },
    () => go("/painel"),
  );
  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4" method="post">
        <Field label="Seu nome">{(p) => <Input {...p} name="name" autoComplete="name" required minLength={2} maxLength={80} autoFocus className={TALL} />}</Field>
        <Field label="E-mail" hint="Só serve para entrar. Nada de propaganda.">
          {(p) => <EmailInput {...p} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Senha" error={problem} hint={`Pelo menos ${PASSWORD_MIN} caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.`}>
          {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required className={TALL} onChange={(e) => setPassword(e.target.value)} onBlur={() => password && setTouched(true)} />}
        </Field>
        {error?.code !== "WEAK_PASSWORD" && <FormError>{error?.message}</FormError>}
        <Submit pending={pending}>{pending ? "Criando sua conta…" : "Criar conta"}</Submit>
      </form>
      <Instead question="Já tem conta?" href="/entrar">Entrar</Instead>
    </>
  );
}

const focus = (element: HTMLElement | null) => element?.focus();

export function ForgotForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { pending, error, onSubmit, again } = useAccess(
    (data) => {
      typedEmail = data.email.trim();
      return authCall("/request-password-reset", { email: typedEmail });
    },
    () => setSentTo(typedEmail),
  );
  if (sentTo) {
    return (
      <>
        {/* O formulário some da tela, então o foco vai para o aviso, e o leitor de tela o lê. */}
        <p ref={focus} tabIndex={-1} className="mb-6 outline-none">Se houver uma conta com <strong className="wrap-anywhere">{sentTo}</strong>, o link chega em instantes e vale por 1 hora. Veja também a caixa de spam.</p>
        <Button look="quiet" className={cx("w-full", TALL)} onClick={() => { again(); setSentTo(null); }}>Usar outro e-mail</Button>
      </>
    );
  }
  return (
    <>
      <p className="mb-6 text-ink-2">Diga o e-mail da sua conta e enviamos um link para criar uma nova senha.</p>
      <form onSubmit={onSubmit} className="space-y-4" method="post">
        <Field label="E-mail da conta">{(p) => <EmailInput {...p} autoFocus />}</Field>
        <FormError>{error?.message}</FormError>
        <Submit pending={pending}>{pending ? "Enviando…" : "Enviar link"}</Submit>
      </form>
    </>
  );
}

/** Um link que não serve mais. No lugar do formulário, o botão para pedir outro. */
export const DeadLink = ({ children }: { children: ReactNode }) => (
  <>
    <p ref={focus} tabIndex={-1} className="mb-6 outline-none">{children}</p>
    <ButtonLink href="/esqueci-senha" className={cx("w-full", TALL)}>Pedir outro link</ButtonLink>
  </>
);

export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const problem = touched ? passwordProblem(password) : null;
  const { pending, error, onSubmit } = useAccess(
    async (data) => {
      setPassword(data.password);
      setTouched(true);
      const weak = passwordProblem(data.password);
      return weak ? { ok: false, error: weak, code: "WEAK_PASSWORD" } : authCall("/reset-password", { newPassword: data.password, token });
    },
    () => go("/entrar?senha=nova"),
  );
  if (error?.code === "INVALID_TOKEN") return <DeadLink>{error.message}</DeadLink>;
  return (
    <form onSubmit={onSubmit} className="space-y-4" method="post">
      <Field label="Nova senha" error={problem} hint={`Pelo menos ${PASSWORD_MIN} caracteres. Os outros aparelhos serão desconectados.`}>
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required className={TALL} onChange={(e) => setPassword(e.target.value)} onBlur={() => password && setTouched(true)} />}
      </Field>
      {error?.code !== "WEAK_PASSWORD" && <FormError>{error?.message}</FormError>}
      <Submit pending={pending}>{pending ? "Salvando…" : "Salvar nova senha"}</Submit>
    </form>
  );
}
