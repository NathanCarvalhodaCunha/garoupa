"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PASSWORD_MIN, passwordProblem } from "@/domain/password";
import { plural } from "@/domain/text";
import type { Note } from "@/domain/types";
import { bringCopy, savePreferences, startOver, startSample } from "@/server/actions/account";
import { authCall } from "../auth/call";
import { PasswordInput } from "../auth/forms";
import { DownloadSimpleIcon, UploadSimpleIcon } from "../icons";
import { setHidden, setTheme, useHidden, useTheme, type Theme } from "../shell/prefs";
import { Button, buttonClass, Field, FormError, Input, NotePicker, Segmented, Switch } from "../ui/controls";
import { Confirm, Dialog, DialogActions } from "../ui/overlays";
import { useRun, useSave } from "../use-save";

export function ProfileForm({ name: initial, email }: { name: string; email: string }) {
  const router = useRouter();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    const result = await authCall("/update-user", { name });
    setPending(false);
    setError(result.ok ? null : result.error);
    if (!result.ok) return;
    toast("Nome salvo");
    router.refresh();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Nome" error={error}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" minLength={2} maxLength={80} required />}</Field>
      <p className="text-sm text-ink-2">Você entra com <strong className="text-ink">{email}</strong>.</p>
      <Button type="submit" look="quiet" pending={pending} disabled={name.trim() === initial}>Salvar nome</Button>
    </form>
  );
}

const THEMES = [{ value: "system", label: "Do aparelho" }, { value: "light", label: "Claro" }, { value: "dark", label: "Escuro" }] as const;

export function LookForm({ note }: { note: Note }) {
  const theme = useTheme();
  const hidden = useHidden();
  const { run } = useRun();
  const [color, setColor] = useState(note);
  return (
    <div className="space-y-5">
      <div><p className="mb-1 text-sm font-semibold">Tema</p><Segmented label="Tema" value={theme} options={THEMES} onChange={(next: Theme) => setTheme(next)} className="max-w-sm" /></div>
      <NotePicker label="Cor do círculo do mês" value={color} onChange={(next) => { setColor(next); run(() => savePreferences({ note: next })); }} />
      <Switch checked={hidden} onChange={setHidden} label="Esconder valores" hint="Borra os números neste aparelho, para abrir em público." />
    </div>
  );
}

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<{ message: string; field: "current" | "next" } | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const weak = passwordProblem(next);
    if (weak) return setError({ message: weak, field: "next" });
    setPending(true);
    const result = await authCall("/change-password", { currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setPending(false);
    if (!result.ok) return setError({ message: result.error, field: result.code === "WEAK_PASSWORD" ? "next" : "current" });
    setError(null);
    setCurrent("");
    setNext("");
    toast("Senha trocada. Os outros aparelhos saíram.");
    router.refresh();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Senha atual" error={error?.field === "current" ? error.message : null}>{(p) => <PasswordInput {...p} autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
        <Field label="Nova senha" error={error?.field === "next" ? error.message : null} hint={`Pelo menos ${PASSWORD_MIN} caracteres.`}>{(p) => <PasswordInput {...p} autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
      </div>
      <Button type="submit" look="quiet" pending={pending}>{pending ? "Trocando…" : "Trocar senha"}</Button>
    </form>
  );
}

export function LeaveOthers() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      look="quiet" pending={pending}
      onClick={async () => {
        setPending(true);
        const result = await authCall("/revoke-other-sessions", {});
        setPending(false);
        if (!result.ok) return void toast.error(result.error);
        toast("Os outros aparelhos saíram");
        router.refresh();
      }}
    >
      Sair dos outros aparelhos
    </Button>
  );
}

/** O arquivo vem com espaços e quebras de linha para ser lido por gente. Sem eles, ocupa perto da metade. */
function compact(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text;
  }
}

function BringCopy() {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const form = useSave();
  const [reading, setReading] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    const text = await file.text().then(compact, () => null);
    setReading(false);
    if (input.current) input.current.value = "";
    if (text === null) return form.fail("Não consegui ler este arquivo. Tente baixar a cópia de novo.");
    form.save(() => bringCopy({ text }), ({ transactions }) => {
      toast(`Cópia trazida, com ${plural(transactions, "transação", "transações")}`);
      router.push("/painel");
    });
  };
  const busy = reading || form.pending;
  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <Button look="quiet" pending={busy} onClick={() => input.current?.click()}><UploadSimpleIcon size={18} aria-hidden />{busy ? "Trazendo…" : "Trazer uma cópia completa"}</Button>
      <p className="text-sm text-ink-2">Escolha o arquivo JSON baixado aqui ou em outro Garoupa.</p>
      <FormError>{form.error}</FormError>
    </div>
  );
}

export function DataTools({ empty }: { empty: boolean }) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useRun();
  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap gap-2">
          {/* Link comum: é um download, não uma página para o roteador buscar antes. */}
          <a href="/exportar?formato=csv" download className={buttonClass("quiet")}><DownloadSimpleIcon size={18} aria-hidden />Transações em CSV</a>
          <a href="/exportar?formato=json" download className={buttonClass("quiet")}><DownloadSimpleIcon size={18} aria-hidden />Cópia completa em JSON</a>
        </div>
        <p className="mt-2 text-sm text-ink-2">O CSV abre no Excel e no Google Planilhas. A cópia completa leva também contas, fixos, metas e investimentos.{!empty && " Ela pode ser trazida de volta para uma conta vazia, aqui ou em outro Garoupa."}</p>
      </div>
      {empty && <div className="border-t border-line pt-5"><BringCopy /></div>}
      <div className="flex flex-wrap gap-2 border-t border-line pt-5">
        {empty && <Button look="quiet" pending={pending} onClick={() => run(() => startSample({}), () => toast("Exemplo carregado. Mexa à vontade."))}>Carregar dados de exemplo</Button>}
        <Button look="quiet" onClick={() => setOpen(true)}>Apagar os dados e recomeçar</Button>
      </div>
      <Confirm open={open} onOpenChange={setOpen} title="Apagar tudo e recomeçar?" action="Apagar meus dados" pending={pending} onConfirm={() => run(() => startOver({}), () => { setOpen(false); toast("Tudo limpo"); })}>
        <p>Transações, contas, cartões, fixos, metas e investimentos somem de vez. Seu login continua. Se quiser guardar algo, baixe a cópia completa antes.</p>
      </Confirm>
    </div>
  );
}

export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    const result = await authCall("/delete-user", { password });
    // Sai com a página inteira, para nada da conta continuar na memória.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (result.ok) return window.location.assign("/");
    setPending(false);
    setError(result.code === "INVALID_PASSWORD" ? "A senha não confere." : result.error);
  };
  return (
    <>
      <Button look="danger" onClick={() => setOpen(true)}>Excluir minha conta</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Excluir sua conta?">
        <form onSubmit={submit} className="space-y-4">
          <p className="text-ink-2">O login {email} e tudo que você guardou aqui somem na hora e não dá para recuperar.</p>
          <Field label="Sua senha, para confirmar" error={error}>{(p) => <PasswordInput {...p} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />}</Field>
          <FormError />
          <DialogActions>
            <Button look="plain" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" look="danger" pending={pending}>{pending ? "Excluindo…" : "Excluir para sempre"}</Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
