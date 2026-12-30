import { addDays, dateIn, diffDays, isIsoDate, monthOf, shiftMonth, weekdayOf, yearOf, type IsoDate } from "./dates";
import { parseMoney, type Cents } from "./money";
import type { Frequency } from "./recurrence";
import { capitalize, normalize } from "./text";
import type { EntryKind, Method, WalletKind } from "./types";

export interface QuickWallet {
  id: string;
  name: string;
  kind: WalletKind;
}

export interface QuickEntry {
  kind: EntryKind;
  description: string;
  /** Valor total da compra, já multiplicado quando a pessoa disse "10x de 240". */
  amount: Cents | null;
  date: IsoDate;
  method: Method | null;
  walletId: string | null;
  installments: number;
  frequency: Frequency | null;
}

interface Token {
  raw: string;
  text: string;
  used: boolean;
}

const INCOME_VERBS = new Set(["recebi", "ganhei", "entrou", "caiu", "vendi", "recebido", "receber"]);
const INCOME_NOUNS = new Set(["salario", "reembolso", "freela", "dividendo", "dividendos", "cashback", "mesada", "rendimento", "estorno"]);
const PAST_VERBS = new Set(["gastei", "paguei", "comprei", "recebi", "ganhei", "entrou", "caiu", "vendi"]);
const FILLER = new Set([
  "no", "na", "nos", "nas", "em", "de", "do", "da", "dos", "das", "com", "por", "pra", "pro", "para",
  "o", "a", "os", "as", "um", "uma", "via", "e", "reais", "real", "conto", "contos", "r$", "gastei", "paguei",
  "comprei", "recebi", "ganhei", "cartao", "conta", "dia",
]);
const METHOD_WORDS: Record<string, Method> = {
  pix: "pix", debito: "debit", credito: "credit", dinheiro: "cash", especie: "cash", boleto: "boleto",
  transferencia: "transfer", ted: "transfer", vr: "benefit", va: "benefit",
};
const WEEKDAY_WORDS: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};
const FREQUENCY_PHRASES: Array<[RegExp, Frequency]> = [
  [/\b(todo mes|todos os meses|por mes|mensal|mensalmente|ao mes|todo(?= dia \d))\b/, "monthly"],
  [/\b(toda semana|por semana|semanal|semanalmente)\b/, "weekly"],
  [/\b(todo ano|por ano|anual|anualmente|ao ano)\b/, "yearly"],
  [/\b(a cada 15 dias|quinzenal|a cada 2 semanas)\b/, "biweekly"],
];

const MONEY = /^\+?(r\$)?\d[\d.]*(,\d{1,2})?$|^\+?(r\$)?\d+(\.\d{1,2})$/;

/** Entende frases como "mercado 45,90 ontem no pix" ou "geladeira 2400 em 10x no Nubank". */
export function parseQuickEntry(input: string, context: { today: IsoDate; wallets: QuickWallet[] }): QuickEntry {
  const { today, wallets } = context;
  const tokens: Token[] = input
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({ raw, text: normalize(raw).replace(/[;!?]+$|[,.]+$/g, ""), used: false }));

  const phrase = () => tokens.map((t) => (t.used ? "\u0000" : t.text)).join(" ");
  /** Marca como usadas as palavras cobertas por um trecho da frase. */
  const consume = (start: number, length: number) => {
    let at = 0;
    for (const token of tokens) {
      const size = token.used ? 1 : token.text.length;
      if (at < start + length && at + size > start) token.used = true;
      at += size + 1;
    }
  };
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const match = pattern.exec(phrase());
    if (match) consume(match.index, match[0].length);
    return match;
  };

  const words = new Set(tokens.map((t) => t.text));
  const has = (set: Set<string>) => [...words].some((w) => set.has(w));
  const plus = tokens[0]?.raw.startsWith("+") ?? false;
  const kind: EntryKind = plus || has(INCOME_VERBS) || has(INCOME_NOUNS) ? "income" : "expense";

  // Conta: o nome mais longo que aparece inteiro na frase ganha.
  let wallet: QuickWallet | null = null;
  for (const candidate of [...wallets].sort((a, b) => b.name.length - a.name.length)) {
    const name = normalize(candidate.name);
    const first = name.split(" ")[0];
    const options = first.length >= 4 && first !== "conta" && first !== "cartao" ? [name, first] : [name];
    const hit = options.map((o) => ({ o, at: ` ${phrase()} `.indexOf(` ${o} `) })).find((h) => h.at >= 0);
    if (hit) {
      consume(hit.at, hit.o.length);
      wallet = candidate;
      break;
    }
  }

  let frequency: Frequency | null = null;
  for (const [pattern, value] of FREQUENCY_PHRASES) {
    if (take(pattern)) {
      frequency = value;
      break;
    }
  }

  // Parcelas: "3x", "em 3 vezes", "10x de 240".
  let installments = 1;
  let perInstallment = false;
  const times = take(/\b(\d{1,2}) ?x\b( de(?= (r\$)?\d))?/) ?? take(/\b(\d{1,2}) vezes\b( de(?= (r\$)?\d))?/);
  if (times) {
    installments = Math.min(Math.max(Number(times[1]), 1), 72);
    perInstallment = Boolean(times[2]);
  }

  // Data.
  let date = today;
  const past = has(PAST_VERBS);
  const explicit = take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (explicit) {
    const [, d, m, y] = explicit;
    const on = (year: number) => `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    const year = yearOf(today);
    // Sem o ano, na virada "28/12" é de dias atrás e "05/01" é da semana que vem.
    const days = [year, year - 1, year + 1].map(on).filter((day) => isIsoDate(day) && !(past && day > today));
    const candidate = y
      ? on(y.length === 2 ? 2000 + Number(y) : Number(y))
      : (days.find((day) => Math.abs(diffDays(today, day)) <= 120) ?? days.find((day) => yearOf(day) <= year));
    if (isIsoDate(candidate)) date = candidate;
  } else {
    const dayNumber = take(/\bdia (\d{1,2})\b/);
    if (dayNumber && Number(dayNumber[1]) >= 1 && Number(dayNumber[1]) <= 31) {
      date = dateIn(monthOf(today), Number(dayNumber[1]));
      if (past && date > today) date = dateIn(shiftMonth(monthOf(today), -1), Number(dayNumber[1]));
      // "Todo mês dia 5", escrito no dia 20, começa no mês que vem.
      else if (frequency === "monthly" && !past && date < today) date = dateIn(shiftMonth(monthOf(today), 1), Number(dayNumber[1]));
    } else if (take(/\banteontem\b/)) date = addDays(today, -2);
    else if (take(/\bontem\b/)) date = addDays(today, -1);
    else if (take(/\bamanha\b/)) date = addDays(today, 1);
    else if (!take(/\bhoje\b/)) {
      const weekday = take(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)(-feira)?( passad[ao])?\b/);
      if (weekday) date = addDays(today, -((weekdayOf(today) - WEEKDAY_WORDS[weekday[1]] + 7) % 7 || 7));
    }
  }

  // Forma de pagamento.
  let method: Method | null = null;
  for (const token of tokens) {
    const found = !token.used && Object.hasOwn(METHOD_WORDS, token.text) ? METHOD_WORDS[token.text] : null;
    if (found) {
      method = found;
      token.used = true;
      break;
    }
  }

  // Valor: prefere quem tem R$ ou centavos; senão, o último número que sobrou.
  const numbers = tokens.filter((t) => !t.used && MONEY.test(t.text));
  const marked = tokens.findIndex((t, i) => !t.used && t.text === "r$" && tokens[i + 1] && MONEY.test(tokens[i + 1].text));
  const chosen =
    (marked >= 0 ? tokens[marked + 1] : undefined) ??
    numbers.find((t) => t.text.includes("r$")) ??
    numbers.find((t) => t.text.includes(",")) ??
    numbers.at(-1);
  let amount: Cents | null = null;
  if (chosen) {
    amount = parseMoney(chosen.text.replace(/^\+/, ""));
    chosen.used = true;
  }
  if (amount !== null && amount <= 0) amount = null;
  if (amount !== null && perInstallment) amount *= installments;

  // Conta e forma de pagamento se completam: cartão implica crédito e vice-versa.
  if (wallet?.kind === "credit_card") method = "credit";
  else if (wallet?.kind === "benefit") method = "benefit";
  if (!wallet && (method === "credit" || (installments > 1 && method === null))) {
    const cards = wallets.filter((w) => w.kind === "credit_card");
    if (cards.length === 1) {
      wallet = cards[0];
      method = "credit";
    }
  }
  if (!wallet && method === "cash") wallet = wallets.find((w) => w.kind === "cash") ?? null;
  if (!wallet && method === "benefit") wallet = wallets.find((w) => w.kind === "benefit") ?? null;

  // O que sobrou é a descrição, sem as palavras de ligação das pontas.
  const rest = tokens.filter((t) => !t.used);
  while (rest.length && FILLER.has(rest[0].text)) rest.shift();
  while (rest.length && FILLER.has(rest[rest.length - 1].text)) rest.pop();
  const kept = rest.filter((t, i) => !(FILLER.has(t.text) && FILLER.has(rest[i + 1]?.text ?? "")));
  const description = capitalize(kept.map((t) => t.raw.replace(/^\+/, "").replace(/[,;]+$/, "")).join(" ").trim());

  return { kind, description, amount, date, method, walletId: wallet?.id ?? null, installments, frequency };
}

const WALLET_FOR: Partial<Record<Method, WalletKind>> = { credit: "credit_card", cash: "cash", benefit: "benefit" };
const METHOD_FOR: Record<WalletKind, Method> = { credit_card: "credit", cash: "cash", benefit: "benefit", checking: "pix", savings: "transfer" };

/** Forma de pagamento que combina com a conta: cartão é crédito, carteira é dinheiro. */
export function methodFor(wallet: Pick<QuickWallet, "kind">, current?: Method | null): Method {
  const natural = METHOD_FOR[wallet.kind];
  if (wallet.kind !== "checking" && wallet.kind !== "savings") return natural;
  return current && !WALLET_FOR[current] ? current : natural;
}

/** Completa o que a frase não disse: qual conta e qual forma de pagamento. */
export function completeEntry(
  entry: Pick<QuickEntry, "kind" | "method" | "walletId" | "installments">,
  wallets: QuickWallet[],
  lastWalletId?: string | null,
): { walletId: string | null; method: Method } {
  const usable = entry.kind === "income" ? wallets.filter((w) => w.kind !== "credit_card") : wallets;
  const byKind = (kind: WalletKind) => usable.find((w) => w.kind === kind);
  const wanted = entry.method ? WALLET_FOR[entry.method] : undefined;
  const wallet =
    usable.find((w) => w.id === entry.walletId) ??
    (wanted ? byKind(wanted) : undefined) ??
    // "em 10x" sem dizer onde quase sempre é cartão.
    (entry.installments > 1 && !entry.method ? byKind("credit_card") : undefined) ??
    (entry.method ? byKind("checking") : undefined) ??
    usable.find((w) => w.id === lastWalletId) ??
    byKind("checking") ??
    usable[0];
  return wallet ? { walletId: wallet.id, method: methodFor(wallet, entry.method) } : { walletId: null, method: entry.method ?? "pix" };
}
