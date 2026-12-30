import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Atalho para quem não entrou: sem cookie de sessão, vai direto para o login.
 * Não é a proteção dos dados. Quem confere a sessão de verdade é cada página e ação.
 */
export function proxy(request: NextRequest) {
  // Salvar é um POST para a própria página. Com a sessão vencida, quem responde é a ação, que sabe levar a pessoa
  // para o login. Um desvio daqui chegaria à página como falta de internet.
  if (request.method === "POST" || getSessionCookie(request, { cookiePrefix: "garoupa" })) return NextResponse.next();
  const url = new URL("/entrar", request.url);
  const { pathname, search } = request.nextUrl;
  if (pathname !== "/painel") url.searchParams.set("depois", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/painel/:path*", "/transacoes/:path*", "/fixos/:path*", "/contas/:path*", "/parcelas/:path*", "/orcamento/:path*",
    "/metas/:path*", "/investimentos/:path*", "/analises/:path*", "/importar/:path*", "/ajustes/:path*", "/exportar/:path*",
  ],
};
