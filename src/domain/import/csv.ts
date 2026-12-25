import { isIsoDate, type IsoDate } from "../dates";
import { parseMoney, type Cents } from "../money";
import { normalize } from "../text";
import { ImportError, tidy, type ImportedRow, type ImportResult } from "./types";

/** Leitor de CSV com aspas, aspas dobradas e quebra de linha dentro do campo. */
export function readCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

const COLUMN_NAMES = {
  date: ["data", "date", "data lancamento", "data do lancamento", "data da compra", "data mov.", "dt. lancamento", "data transacao"],
  description: ["descricao", "description", "title", "historico", "lancamento", "estabelecimento", "detalhes", "memo", "nome"],
  extra: ["descricao complementar", "complemento", "documento"],
  amount: ["valor", "amount", "valor (r$)", "valor em r$", "valor r$", "quantia", "value"],
  credit: ["credito", "entrada", "entradas", "credito (r$)", "entradas (r$)"],
  debit: ["debito", "saida", "saidas", "debito (r$)", "saidas (r$)"],
  id: ["identificador", "id", "fitid", "id da transacao"],
} as const;
type Column = keyof typeof COLUMN_NAMES;

function findHeader(rows: string[][]): { at: number; columns: Partial<Record<Column, number>> } | null {
  for (let at = 0; at < Math.min(rows.length, 25); at++) {
    const cells = rows[at].map((c) => normalize(c));
    const columns: Partial<Record<Column, number>> = {};
    for (const column of Object.keys(COLUMN_NAMES) as Column[]) {
      const names: readonly string[] = COLUMN_NAMES[column];
      for (const name of names) {
        const index = cells.indexOf(name);
        if (index >= 0 && !Object.values(columns).includes(index)) {
          columns[column] = index;
          break;
        }
      }
    }
    const hasAmount = columns.amount !== undefined || columns.credit !== undefined || columns.debit !== undefined;
    if (columns.date !== undefined && hasAmount) return { at, columns };
  }
  return null;
}

function parseDate(raw: string): IsoDate | null {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) {
    const date = `${iso[1]}-${iso[2]}-${iso[3]}`;
    return isIsoDate(date) ? date : null;
  }
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/.exec(text);
  if (!br) return null;
  const year = br[3].length === 2 ? `20${br[3]}` : br[3];
  const date = `${year}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
  return isIsoDate(date) ? date : null;
}

function signedAmount(row: string[], columns: Partial<Record<Column, number>>): Cents | null {
  const read = (column: Column): Cents | null => {
    const raw = columns[column] === undefined ? "" : (row[columns[column]!] ?? "");
    if (!raw) return null;
    // "1.234,56 D" e "(1.234,56)" também significam saída.
    const negative = /\bD$|^\(.*\)$/i.test(raw.trim());
    const value = parseMoney(raw.replace(/\s*[CD]$/i, "").replace(/[()]/g, ""));
    return value === null ? null : negative ? -Math.abs(value) : value;
  };
  if (columns.amount !== undefined) return read("amount");
  const credit = read("credit");
  const debit = read("debit");
  if (credit) return Math.abs(credit);
  if (debit) return -Math.abs(debit);
  return null;
}

export function parseCsv(text: string): ImportResult {
  const candidates = [";", ",", "\t"].map((delimiter) => {
    const rows = readCsv(text, delimiter);
    return { rows, header: findHeader(rows) };
  });
  const found = candidates.find((c) => c.header);
  if (!found?.header) {
    throw new ImportError("Não achei as colunas de data e valor. Confira se a primeira linha tem os nomes das colunas.");
  }
  const { at, columns } = found.header;

  const rows: ImportedRow[] = [];
  const skipped: ImportResult["skipped"] = [];
  const seen = new Map<string, number>();
  found.rows.slice(at + 1).forEach((cells, index) => {
    const line = at + index + 2;
    if (cells.every((c) => c === "")) return;
    const date = parseDate(cells[columns.date!] ?? "");
    if (!date) return void skipped.push({ line, reason: "sem data válida" });
    const amount = signedAmount(cells, columns);
    if (amount === null) return void skipped.push({ line, reason: "sem valor" });
    if (amount === 0) return void skipped.push({ line, reason: "valor zerado" });

    const parts = [columns.description, columns.extra]
      .map((c) => (c === undefined ? "" : (cells[c] ?? "")))
      .filter((part, i, all) => part && all.indexOf(part) === i);
    const description = (parts.join(" ").replace(/\s+/g, " ").trim() || "Sem descrição").slice(0, 120);
    const id = columns.id === undefined ? "" : (cells[columns.id] ?? "");
    const base = `csv:${id || normalize(description)}:${date}:${amount}`;
    const nth = (seen.get(base) ?? 0) + 1;
    seen.set(base, nth);
    rows.push({ key: nth === 1 ? base : `${base}#${nth}`, date, description: tidy(description), amount });
  });

  if (rows.length === 0) throw new ImportError("Não encontrei nenhum lançamento neste CSV.");
  return { format: "csv", rows, skipped };
}

/**
 * Fatura de cartão costuma trazer as compras com valor positivo.
 * Quando a maioria é positiva num cartão, os sinais estão invertidos.
 */
export function looksLikeCardStatement(rows: ImportedRow[]): boolean {
  const positive = rows.filter((r) => r.amount > 0).length;
  return rows.length > 0 && positive / rows.length > 0.5;
}
