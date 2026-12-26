"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { invoiceMonthFor, invoicePeriod } from "@/domain/cards";
import { formatDate, monthName, monthOf, shiftMonth, shortDay } from "@/domain/dates";
import { looksLikeCardStatement, parseCsv } from "@/domain/import/csv";
import { decodeBankFile, parseOfx } from "@/domain/import/ofx";
import { ImportError, type ImportedRow, type ImportResult } from "@/domain/import/types";
import { formatMoney, sum } from "@/domain/money";
import { capitalize, normalize, plural } from "@/domain/text";
import { importRows, previewImport, undoImport } from "@/server/actions/finance";
import type { PreviewRow } from "@/server/services/imports";
import type { WalletView } from "@/server/services/wallets";
import type { Book } from "../entry/book";
import { WalletField } from "../entry/fields";
import { UploadSimpleIcon } from "../icons";
import { Amount, cx, Panel } from "../ui/basics";
import { Button, Field, FormError, Select, Switch } from "../ui/controls";
import { useSave } from "../use-save";

const MAX_BYTES = 5_000_000;
const PAGE = 120;

/** Destino da linha: "f" fixo, "c:id" categoria, "t:id" outra conta, "" sem categoria. */
type Target = string;
interface Row extends ImportedRow {
  preview: PreviewRow;
  on: boolean;
  target: Target;
}

function readFile(bytes: Uint8Array): ImportResult {
  const start = String.fromCharCode(...bytes.slice(0, 4));
  if (start === "%PDF") throw new ImportError("Este arquivo é um PDF. No aplicativo do banco, escolha exportar em OFX ou CSV.");
  if (start.startsWith("PK") || start === "\u00d0\u00cf\u0011\u00e0") throw new ImportError("Este arquivo é uma planilha do Excel. Abra e salve como CSV, ou exporte em OFX no banco.");
  const text = decodeBankFile(bytes);
  return /<OFX>/i.test(text) ? parseOfx(text) : parseCsv(text);
}

/** A fatura em que cai a maioria das compras do arquivo. */
function likelyInvoice(rows: ImportedRow[], wallet: WalletView): string | null {
  if (!wallet.card) return null;
  const count = new Map<string, number>();
  for (const row of rows) {
    const month = invoiceMonthFor(row.date, wallet.card);
    count.set(month, (count.get(month) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}

export function ImportScreen({ book }: { book: Book }) {
  const { wallets, today } = book;
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [walletId, setWalletId] = useState(wallets.find((w) => w.kind === "checking")?.id ?? wallets[0]?.id ?? "");
  const [file, setFile] = useState<{ name: string; result: ImportResult } | null>(null);
  const [flip, setFlip] = useState(false);
  const [invoice, setInvoice] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [checking, startCheck] = useTransition();
  const form = useSave();
  const wallet = wallets.find((w) => w.id === walletId);

  const check = (result: ImportResult, target: WalletView, flipped: boolean) => {
    const list = flipped ? result.rows.map((row) => ({ ...row, amount: -row.amount })) : result.rows;
    setProblem(null);
    startCheck(async () => {
      const answer = await previewImport({ walletId: target.id, rows: list }).catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }));
      if (!answer.ok) {
        setRows(null);
        return setProblem(answer.error);
      }
      setRows(list.map((row, i) => {
        const preview = answer.data[i];
        const { match, categoryId, otherWalletId } = preview;
        return { ...row, preview, on: match.state === "new" || match.state === "fixed", target: match.state === "fixed" ? "f" : otherWalletId ? `t:${otherWalletId}` : categoryId ? `c:${categoryId}` : "" };
      }));
    });
  };
  const start = (result: ImportResult, target: WalletView) => {
    const flipped = target.card !== null && looksLikeCardStatement(result.rows);
    setFlip(flipped);
    setInvoice(likelyInvoice(result.rows, target));
    check(result, target, flipped);
  };
  const open = async (picked: File | undefined) => {
    if (!picked || !wallet) return;
    setRows(null);
    setFile(null);
    if (picked.size > MAX_BYTES) return setProblem("Este arquivo passa de 5 MB. Baixe um período menor.");
    try {
      const result = readFile(new Uint8Array(await picked.arrayBuffer()));
      setFile({ name: picked.name, result });
      start(result, wallet);
    } catch (error) {
      setProblem(error instanceof ImportError ? error.message : "Não consegui ler este arquivo. Tente baixar de novo no banco.");
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  // Mudar uma linha muda junto as outras de mesma descrição: ninguém quer classificar a padaria vinte vezes.
  const setTarget = (key: string, target: Target) => setRows((all) => {
    const changed = all!.find((r) => r.key === key)!;
    const name = normalize(changed.description);
    return all!.map((r) => (r.key === key || (r.target === changed.target && Math.sign(r.amount) === Math.sign(changed.amount) && normalize(r.description) === name) ? { ...r, target, on: r.key === key ? true : r.on } : r));
  });
  const toggle = (key: string) => setRows((all) => all!.map((r) => (r.key === key ? { ...r, on: !r.on } : r)));

  const chosen = rows?.filter((r) => r.on) ?? [];
  const submit = () => form.save(
    () => importRows({
      walletId, invoiceMonth: wallet?.card ? invoice : null,
      rows: chosen.map(({ key, date, description, amount, target, preview }) => ({
        key, date, description, amount,
        categoryId: target.startsWith("c:") ? target.slice(2) : null,
        otherWalletId: target.startsWith("t:") ? target.slice(2) : null,
        fixed: target === "f" && preview.match.state === "fixed" ? { recurringId: preview.match.recurringId, date: preview.match.date } : null,
      })),
    }),
    ({ ids }) => {
      const last = chosen.reduce((max, r) => (r.date > max ? r.date : max), chosen[0].date);
      const undo = async () => {
        const back = await undoImport({ ids }).catch(() => null);
        if (back?.ok) toast("Importação desfeita");
        else toast.error("Não deu para desfazer. Tente de novo.");
      };
      toast(`${plural(ids.length, "lançamento importado", "lançamentos importados")}`, { duration: 12_000, action: { label: "Desfazer", onClick: () => void undo() } });
      const month = monthOf(last);
      router.push(month === monthOf(today) ? "/transacoes" : `/transacoes?mes=${month}`);
    },
  );

  if (!wallet) return <Panel mark="arquivo"><p>Crie uma conta antes de importar o extrato dela.</p></Panel>;
  const fresh = rows?.filter((r) => r.preview.match.state === "new" || r.preview.match.state === "fixed") ?? [];
  const known = rows?.filter((r) => r.preview.match.state === "imported" || r.preview.match.state === "similar") ?? [];
  const months = invoice ? [-3, -2, -1, 0, 1, 2, 3].map((n) => shiftMonth(invoice, n)) : [];
  const list = { book, walletId, today, onTarget: setTarget, onToggle: toggle };

  return (
    <div className="space-y-5">
      <Panel mark="arquivo">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="space-y-4">
            <WalletField
              label="De qual conta é o extrato" wallets={wallets} value={walletId}
              onChange={(id) => {
                setWalletId(id);
                if (file) start(file.result, wallets.find((w) => w.id === id)!);
              }}
            />
            {file && wallet.card && invoice && (
              <>
                <Field label="Qual fatura">
                  {(p) => <Select {...p} value={invoice} onChange={(e) => setInvoice(e.target.value)}>{months.map((m) => <option key={m} value={m}>{capitalize(monthName(m, today))}, vence {formatDate(invoicePeriod(m, wallet.card!).dueOn)}</option>)}</Select>}
                </Field>
                <Switch checked={flip} onChange={(next) => { setFlip(next); check(file.result, wallet, next); }} label="Compras vêm com valor positivo" hint="Mude se os gastos aparecerem como receita." />
              </>
            )}
          </div>
          <label
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); }}
            className={cx("grid min-h-36 cursor-pointer place-items-center rounded-control border-[1.5px] border-dashed px-4 py-5 text-center has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent", over ? "border-accent bg-well" : "border-line-strong hover:bg-well")}
          >
            <input ref={input} type="file" accept=".ofx,.csv,.txt,text/csv,application/x-ofx" className="sr-only" onChange={(e) => void open(e.target.files?.[0])} />
            <span>
              <UploadSimpleIcon size={26} className="mx-auto mb-2 text-accent" aria-hidden />
              <span className="block font-semibold">{file ? file.name : "Escolha o arquivo do banco"}</span>
              <span className="mt-0.5 block text-sm text-ink-2">{file ? `${plural(file.result.rows.length, "linha", "linhas")}. Toque para trocar.` : "OFX ou CSV. Também dá para arrastar até aqui."}</span>
            </span>
          </label>
        </div>
        {!file && <p className="mt-5 max-w-[70ch] text-sm text-ink-2">No aplicativo ou no site do banco, procure por exportar extrato (ou fatura) e prefira o formato OFX. O arquivo não fica guardado: só entram as linhas que você confirmar.</p>}
        <div className="mt-3 empty:hidden"><FormError>{problem}</FormError></div>
      </Panel>

      {checking && !rows && <p role="status" className="text-ink-2">Comparando com o que você já anotou…</p>}
      {rows && file && (
        <>
          <Panel title={fresh.length ? plural(fresh.length, "linha nova", "linhas novas") : "Nada novo neste arquivo"} aside={checking ? "Atualizando…" : undefined}>
            {fresh.length === 0 ? <p className="text-ink-2">Tudo que está nele já aparece nas suas transações.</p> : <Rows rows={fresh} {...list} />}
          </Panel>
          {known.length > 0 && (
            <details className="rounded-panel bg-surface p-4 sm:p-5">
              <summary className="w-fit rounded-control font-semibold">{plural(known.length, "linha já está aqui", "linhas já estão aqui")}</summary>
              <p className="mt-2 mb-1 text-sm text-ink-2">Ficam de fora para não contar duas vezes. Marque se alguma for outra compra.</p>
              <Rows rows={known} {...list} />
            </details>
          )}
          {file.result.skipped.length > 0 && (
            <details className="text-sm text-ink-2">
              <summary className="w-fit rounded-control">{plural(file.result.skipped.length, "linha ficou de fora", "linhas ficaram de fora")}</summary>
              <ul className="mt-1 list-disc pl-5">{file.result.skipped.slice(0, 50).map((s) => <li key={s.line}>Linha {s.line}: {s.reason}</li>)}</ul>
            </details>
          )}
          <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-surface p-4 shadow-[0_0_0_1px_var(--line),0_14px_30px_-18px_rgb(3_12_18/0.5)] md:bottom-4">
            <p>
              {plural(chosen.length, "linha marcada", "linhas marcadas")}
              <span className="block text-sm text-ink-2">saem <Amount value={-sum(chosen.filter((r) => r.amount < 0).map((r) => r.amount))} />, entram <Amount value={sum(chosen.filter((r) => r.amount > 0).map((r) => r.amount))} /></span>
            </p>
            <Button disabled={chosen.length === 0 || checking} pending={form.pending} onClick={submit}>{form.pending ? "Importando…" : chosen.length ? `Importar ${plural(chosen.length, "linha", "linhas")}` : "Importar"}</Button>
            {form.error && <div className="w-full"><FormError>{form.error}</FormError></div>}
          </div>
        </>
      )}
    </div>
  );
}

function Rows({ rows, book, walletId, today, onTarget, onToggle }: { rows: Row[]; book: Book; walletId: string; today: string; onTarget: (key: string, target: Target) => void; onToggle: (key: string) => void }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <ul className="divide-y divide-line">
        {rows.slice(0, shown).map((row) => <RowItem key={row.key} row={row} book={book} walletId={walletId} today={today} onTarget={onTarget} onToggle={onToggle} />)}
      </ul>
      {rows.length > shown && <Button look="quiet" size="sm" className="mt-3" onClick={() => setShown(shown + PAGE)}>Mostrar mais {Math.min(PAGE, rows.length - shown)}</Button>}
    </>
  );
}

function RowItem({ row, book, walletId, today, onTarget, onToggle }: { row: Row; book: Book; walletId: string; today: string; onTarget: (key: string, target: Target) => void; onToggle: (key: string) => void }) {
  const { match } = row.preview;
  const kind = row.amount < 0 ? "expense" : "income";
  const others = book.wallets.filter((w) => w.id !== walletId && (row.amount < 0 || !w.card));
  const onCard = Boolean(book.wallets.find((w) => w.id === walletId)?.card);
  return (
    <li className={cx("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 md:grid-cols-[auto_minmax(0,1fr)_14rem_7.5rem]", !row.on && "opacity-60")}>
      <label className="grid size-11 cursor-pointer place-items-center md:pointer-fine:size-9"><input type="checkbox" className="size-5 accent-(--button)" checked={row.on} onChange={() => onToggle(row.key)} aria-label={`Importar ${row.description}, ${formatMoney(row.amount)}`} /></label>
      <span className="min-w-0">
        <span className="name font-semibold" title={row.description}>{row.description}</span>
        <span className="block text-sm text-ink-2">
          {shortDay(row.date, today)}
          {match.state === "similar" && `, parece ser ${match.description}, de ${shortDay(match.date, today)}`}
          {match.state === "imported" && ", já importada antes"}
          {match.state === "fixed" && row.target === "f" && `, confirma ${match.description} de ${shortDay(match.date, today)}`}
        </span>
      </span>
      <Select aria-label={`Categoria de ${row.description}`} value={row.target} onChange={(e) => onTarget(row.key, e.target.value)} className="col-span-2 col-start-2 row-start-2 min-h-9! py-1! text-sm md:col-span-1 md:col-start-3 md:row-start-1">
        {match.state === "fixed" && <option value="f">Fixo: {match.description}</option>}
        <option value="">Sem categoria</option>
        <optgroup label={kind === "expense" ? "Gasto" : "Receita"}>{book.categories.filter((c) => c.kind === kind).map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup>
        {others.length > 0 && !(onCard && row.amount < 0) && (
          <optgroup label="Só mudou de lugar">{others.map((w) => <option key={w.id} value={`t:${w.id}`}>{row.amount > 0 ? `Veio de ${w.name}` : w.card ? `Fatura de ${w.name}` : `Foi para ${w.name}`}</option>)}</optgroup>
        )}
      </Select>
      <span className={cx("fig col text-right md:col-start-4", row.amount > 0 && "text-accent")}>{row.amount > 0 ? "+" : ""}{formatMoney(Math.abs(row.amount))}</span>
    </li>
  );
}
