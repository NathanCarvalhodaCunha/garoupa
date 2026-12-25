"use client";

import Link from "next/link";
import { useState, type ComponentProps, type FormEvent } from "react";
import { PASSWORD_MIN, passwordProblem } from "@/domain/password";
import { EyeIcon, EyeSlashIcon } from "../icons";
import { Button, Field, FormError, IconButton, Input } from "../ui/controls";
import { authCall, type AuthResult } from "./call";

export function PasswordInput(props: ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <Input {...props} type={shown ? "text" : "password"} className="pr-12" autoCapitalize="none" spellCheck={false} />
      <IconButton label={shown ? "Esconder senha" : "Mostrar senha"} aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute inset-y-0 right-0.5 my-auto md:pointer-fine:size-9">
        {shown ? <EyeSlashIcon size={20} /> : <EyeIcon size={20} />}
      </IconButton>
    </span>
  );
}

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
  return { pending, error, onSubmit };
}

// Carrega a página de novo de propósito: nada de uma sessão anterior sobrevive na memória.
const go = (path: string) => window.location.assign(path);

export function SignInForm({ next, canSignUp }: { next: string; canSignUp: boolean }) {
  const { pending, error, onSubmit } = useAccess((data) => authCall("/sign-in/email", { email: data.email.trim(), password: data.password }), () => go(next));
  return (
    <form onSubmit={onSubmit} className="space-y-4" method="post">
      <Field label="E-mail">{(p) => <Input {...p} name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required autoFocus />}</Field>
      <Field label="Senha">{(p) => <PasswordInput {...p} name="password" autoComplete="current-password" required />}</Field>
      <FormError>{error?.message}</FormError>
      <Button type="submit" pending={pending} className="w-full">{pending ? "Entrando…" : "Entrar"}</Button>
      <p className="flex flex-wrap justify-between gap-2 text-sm text-ink-2">
        {canSignUp && <span>Primeira vez aqui? <Link className="link" href="/cadastrar">Criar conta</Link></span>}
        <Link className="link" href="/esqueci-senha">Esqueci a senha</Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const problem = touched ? passwordProblem(password, email) : null;
  const { pending, error, onSubmit } = useAccess(
    async (data) => {
      setTouched(true);
      const weak = passwordProblem(data.password, data.email);
      if (weak) return { ok: false, error: weak, code: "WEAK_PASSWORD" };
      return authCall("/sign-up/email", { name: data.name, email: data.email.trim(), password: data.password });
    },
    () => go("/painel"),
  );
  return (
    <form onSubmit={onSubmit} className="space-y-4" method="post">
      <Field label="Seu nome">{(p) => <Input {...p} name="name" autoComplete="name" required minLength={2} maxLength={80} autoFocus />}</Field>
      <Field label="E-mail" hint="Só serve para entrar. Nada de propaganda.">
        {(p) => <Input {...p} name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <Field label="Senha" error={problem} hint={`Pelo menos ${PASSWORD_MIN} caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.`}>
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => password && setTouched(true)} />}
      </Field>
      {error?.code !== "WEAK_PASSWORD" && <FormError>{error?.message}</FormError>}
      <Button type="submit" pending={pending} className="w-full">{pending ? "Criando sua conta…" : "Criar conta"}</Button>
      <p className="text-sm text-ink-2">Já tem conta? <Link className="link" href="/entrar">Entrar</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const { pending, error, onSubmit } = useAccess((data) => authCall("/request-password-reset", { email: data.email.trim() }), () => setSent(true));
  if (sent) return <p role="status">Se houver uma conta com esse e-mail, o link para criar uma nova senha chega em instantes. Ele vale por 1 hora. Confira também a caixa de spam.</p>;
  return (
    <form onSubmit={onSubmit} className="space-y-4" method="post">
      <Field label="E-mail da conta">{(p) => <Input {...p} name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required autoFocus />}</Field>
      <FormError>{error?.message}</FormError>
      <Button type="submit" pending={pending} className="w-full">{pending ? "Enviando…" : "Enviar link"}</Button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const problem = touched ? passwordProblem(password) : null;
  const { pending, error, onSubmit } = useAccess(
    async (data) => {
      setTouched(true);
      const weak = passwordProblem(data.password);
      return weak ? { ok: false, error: weak, code: "WEAK_PASSWORD" } : authCall("/reset-password", { newPassword: data.password, token });
    },
    () => go("/entrar?senha=nova"),
  );
  return (
    <form onSubmit={onSubmit} className="space-y-4" method="post">
      <Field label="Nova senha" error={problem} hint={`Pelo menos ${PASSWORD_MIN} caracteres. Os outros aparelhos serão desconectados.`}>
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => password && setTouched(true)} />}
      </Field>
      {error?.code !== "WEAK_PASSWORD" && <FormError>{error?.message}</FormError>}
      <Button type="submit" pending={pending} className="w-full">{pending ? "Salvando…" : "Salvar nova senha"}</Button>
    </form>
  );
}
