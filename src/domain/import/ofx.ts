import { isIsoDate } from "../dates";
import { parseMoney } from "../money";
import { ImportError, tidy, type ImportedRow, type ImportResult } from "./types";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (text: string): string =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole);

/** OFX é SGML: a maioria dos bancos não fecha as tags, alguns fecham. */
function field(block: string, name: string): string {
  const match = new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(block);
  return match ? decode(match[1]).replace(/\s+/g, " ").trim() : "";
}

function amountOf(raw: string): number | null {
  // "-45.9", "-45,90" e "1234.567" aparecem em arquivos reais.
  const plain = /^([+-]?\d+)[.,](\d{3,})$/.exec(raw);
  return plain ? Math.round(Number(`${plain[1]}.${plain[2]}`) * 100) : parseMoney(raw);
}

export function parseOfx(text: string): ImportResult {
  if (!/<OFX>/i.test(text)) throw new ImportError("Este arquivo não parece ser um OFX.");
  const rows: ImportedRow[] = [];
  const skipped: ImportResult["skipped"] = [];
  const seen = new Map<string, number>();

  const blocks = text.split(/<STMTTRN>/i).slice(1);
  blocks.forEach((raw, index) => {
    const block = raw.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    const posted = field(block, "DTPOSTED");
    const date = `${posted.slice(0, 4)}-${posted.slice(4, 6)}-${posted.slice(6, 8)}`;
    const amount = amountOf(field(block, "TRNAMT"));
    if (!isIsoDate(date)) return void skipped.push({ line: index + 1, reason: "data inválida" });
    if (amount === null) return void skipped.push({ line: index + 1, reason: "valor inválido" });
    if (amount === 0) return void skipped.push({ line: index + 1, reason: "valor zerado" });

    const memo = field(block, "MEMO");
    const name = field(block, "NAME");
    const description = (name && memo && !memo.includes(name) ? `${name} ${memo}` : memo || name) || "Sem descrição";
    const id = field(block, "FITID");
    // Alguns bancos repetem o FITID em lançamentos diferentes; o contador separa.
    const base = `ofx:${id || description}:${date}:${amount}`;
    const nth = (seen.get(base) ?? 0) + 1;
    seen.set(base, nth);
    rows.push({ key: nth === 1 ? base : `${base}#${nth}`, date, description: tidy(description.slice(0, 120)), amount });
  });

  if (rows.length === 0) throw new ImportError("Não encontrei nenhum lançamento neste OFX.");
  return { format: "ofx", rows, skipped };
}

/** O cabeçalho do OFX diz a codificação; bancos brasileiros ainda usam Windows-1252. */
export function decodeBankFile(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 600));
  if (/CHARSET:\s*1252|ENCODING:\s*USASCII|encoding="?(windows-1252|iso-8859-1)/i.test(head)) {
    const utf8 = tryUtf8(bytes);
    // Há bancos que declaram 1252 mas gravam UTF-8; se for UTF-8 válido com acentos, acredita no conteúdo.
    if (utf8 !== null && /[\u00c0-\u017f]/.test(utf8)) return utf8;
    return new TextDecoder("windows-1252").decode(bytes);
  }
  return tryUtf8(bytes) ?? new TextDecoder("windows-1252").decode(bytes);
}

function tryUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\ufeff/, "");
  } catch {
    return null;
  }
}
