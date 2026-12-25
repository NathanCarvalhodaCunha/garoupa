/** Todo valor em dinheiro circula pelo sistema como inteiro, em centavos. */
export type Cents = number;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlWhole = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const decimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(cents: Cents, options: { whole?: boolean; sign?: boolean } = {}): string {
  const formatter = options.whole ? brlWhole : brl;
  const text = formatter.format(Math.abs(cents) / 100);
  if (cents < 0) return `−${text}`;
  return options.sign && cents > 0 ? `+${text}` : text;
}

/** Só o número, sem "R$": usado para preencher campos de formulário. */
export function formatAmount(cents: Cents): string {
  return decimal.format(cents / 100);
}

/** Eixos de gráfico: 950, 1,2 mil, 35 mil, 1,4 mi. */
export function formatCompact(cents: Cents): string {
  const value = cents / 100;
  const abs = Math.abs(value);
  const short = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  if (abs >= 1_000_000) return `${short(value / 1_000_000)} mi`;
  if (abs >= 1_000) return `${short(value / 1_000)} mil`;
  return Math.round(value).toLocaleString("pt-BR");
}

export function formatPercent(ratio: number, digits = 0): string {
  return ratio.toLocaleString("pt-BR", {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * Entende o jeito que as pessoas digitam valores: "1.234,56", "1234.56",
 * "R$ 45", "45,9". Devolve null quando não dá para ter certeza.
 */
export function parseMoney(input: string): Cents | null {
  const raw = input.replace(/[R$\s\u00a0]/gi, "").replace(/[−–]/g, "-");
  if (!/^[+-]?[\d.,]*\d[\d.,]*$/.test(raw)) return null;

  const negative = raw.startsWith("-");
  const digits = raw.replace(/^[+-]/, "");
  const lastComma = digits.lastIndexOf(",");
  const lastDot = digits.lastIndexOf(".");

  let separator = "";
  if (lastComma >= 0 && lastDot >= 0) {
    separator = lastComma > lastDot ? "," : ".";
  } else if (lastComma >= 0) {
    separator = ",";
  } else if (lastDot >= 0 && digits.length - lastDot - 1 !== 3) {
    // "1.234" é mil duzentos e trinta e quatro; "12.5" é doze e cinquenta.
    separator = ".";
  }

  let whole = digits;
  let fraction = "";
  if (separator) {
    const at = digits.lastIndexOf(separator);
    whole = digits.slice(0, at);
    fraction = digits.slice(at + 1);
    if (whole.includes(separator) || fraction.length > 2) return null;
  }

  whole = whole.replace(/[.,]/g, "");
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) return null;
  if (whole.length > 12) return null;

  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
  return negative ? -cents : cents;
}

/**
 * Divide um total em partes iguais sem perder centavos: os que sobram
 * vão para as primeiras parcelas, como fazem as lojas.
 */
export function splitCents(total: Cents, parts: number): Cents[] {
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError("parts precisa ser um inteiro positivo");
  const base = Math.trunc(total / parts);
  const rest = total - base * parts;
  const step = Math.sign(rest);
  return Array.from({ length: parts }, (_, i) => base + (i < Math.abs(rest) ? step : 0));
}

export function sum(values: Iterable<Cents>): Cents {
  let total = 0;
  for (const value of values) total += value;
  return total;
}
