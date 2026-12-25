/**
 * Endereços que só existem dentro de casa: o próprio computador e a rede local.
 * Neles o Garoupa funciona sem configurar nada; para um domínio público é
 * preciso dizer qual é, em APP_URL.
 */
export function isPrivateHost(host: string): boolean {
  const name = host.toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  if (name === "localhost" || name === "::1" || /\.(localhost|local|lan|home|home\.arpa|internal)$/.test(name)) return true;
  const ip = name.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (!ip) return /^[a-z0-9-]+$/.test(name);
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/** Só aceita caminhos internos, para o login não virar trampolim para outro site. */
export function safePath(path: string | null | undefined, fallback = "/painel"): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\u0000-\u001f]/.test(path)) return fallback;
  return path;
}
