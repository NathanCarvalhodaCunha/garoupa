const BROWSERS: Array<[RegExp, string]> = [
  [/Edg(e|A|iOS)?\//, "Edge"], [/OPR\/|Opera/, "Opera"], [/SamsungBrowser\//, "Samsung Internet"], [/Firefox\/|FxiOS\//, "Firefox"],
  [/CriOS\/|Chrome\//, "Chrome"], [/Safari\//, "Safari"],
];
const SYSTEMS: Array<[RegExp, string]> = [
  [/iPhone/, "no iPhone"], [/iPad/, "no iPad"], [/Android/, "no Android"], [/Windows/, "no Windows"], [/Mac OS X|Macintosh/, "no Mac"], [/CrOS/, "no Chromebook"], [/Linux/, "no Linux"],
];

/** "Chrome no Windows", a partir do que o navegador diz de si. */
export function deviceName(userAgent: string | null | undefined): string {
  const text = userAgent ?? "";
  const find = (list: Array<[RegExp, string]>) => list.find(([pattern]) => pattern.test(text))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  if (!browser && !system) return "Aparelho desconhecido";
  return browser ? [browser, system].filter(Boolean).join(" ") : `Aparelho ${system!.replace(/^no /, "")}`;
}
