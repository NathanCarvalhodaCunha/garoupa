import type { IsoDate } from "../dates";
import type { Cents } from "../money";

export interface ImportedRow {
  /** Identificador estável: reimportar o mesmo extrato não duplica nada. */
  key: string;
  date: IsoDate;
  description: string;
  /** Com sinal: negativo saiu, positivo entrou. */
  amount: Cents;
}

export interface ImportResult {
  format: "ofx" | "csv";
  rows: ImportedRow[];
  /** Linhas que não deu para entender, com o motivo. */
  skipped: Array<{ line: number; reason: string }>;
}

export class ImportError extends Error {}

const SMALL = new Set(["a", "as", "o", "os", "e", "de", "da", "das", "do", "dos", "em", "no", "na", "nos", "nas", "com", "para", "por"]);
const KEEP = new Set(["ted", "doc", "iof", "ir", "irpf", "iptu", "ipva", "inss", "fgts", "tv", "ltda", "sa", "me", "cdb", "lci", "lca"]);

/** Banco escreve tudo em maiúsculas. "PADARIA DO BAIRRO" vira "Padaria do Bairro". */
export function tidy(description: string): string {
  if (/\p{Ll}/u.test(description) || !/\p{Lu}{3}/u.test(description)) return description;
  return description.toLocaleLowerCase("pt-BR").replace(/[\p{L}\d]+/gu, (word, at: number) =>
    KEEP.has(word) ? word.toUpperCase() : at > 0 && SMALL.has(word) ? word : word[0].toLocaleUpperCase("pt-BR") + word.slice(1));
}
