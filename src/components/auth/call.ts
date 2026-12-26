const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha não conferem.",
  INVALID_EMAIL: "Confira o e-mail: falta alguma parte.",
  INVALID_PASSWORD: "A senha atual não confere.",
  INVALID_TOKEN: "Este link já foi usado ou venceu.",
  EMAIL_PASSWORD_SIGN_UP_DISABLED: "Este Garoupa não está aceitando novos cadastros.",
  INVALID_ORIGIN: "Este endereço ainda não foi liberado. Quem cuida deste Garoupa precisa colocar ele em APP_URL.",
  RESET_PASSWORD_DISABLED: "A recuperação por e-mail não está ligada neste Garoupa.",
};
/** Estas já chegam do servidor em português. */
const TRANSLATED = new Set(["WEAK_PASSWORD", "INVALID_NAME", "TOO_MANY_ATTEMPTS"]);

export type AuthResult = { ok: true; data: Record<string, unknown> | null } | { ok: false; error: string; code?: string };

/** Fala com o serviço de login. Passa pela rota, e não por uma ação, para valer o limite de tentativas. */
export async function authCall(path: string, body: Record<string, unknown>): Promise<AuthResult> {
  try {
    const response = await fetch(`/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (response.ok) return { ok: true, data };
    const code = data?.code ?? "";
    if (TRANSLATED.has(code) && data?.message) return { ok: false, error: data.message, code };
    if (code.startsWith("USER_ALREADY_EXISTS")) return { ok: false, error: "Já existe uma conta com este e-mail. Entre com ela ou recupere a senha.", code };
    if (response.status === 429) {
      const minutes = Math.ceil(Number(response.headers.get("x-retry-after")) / 60) || 1;
      return { ok: false, error: `Muitas tentativas seguidas. Espere ${minutes === 1 ? "1 minuto" : `${minutes} minutos`} e tente de novo.`, code };
    }
    return { ok: false, error: MESSAGES[code] ?? "Não deu certo agora. Tente de novo em instantes.", code };
  } catch {
    return { ok: false, error: "Sem conexão com o servidor. Confira sua internet e tente de novo." };
  }
}
