import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { redirect } from "next/navigation";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { attempt, OFFLINE, OUTDATED } from "@/components/attempt";
import { FormError } from "@/components/ui/controls";

describe("quando a ação nem chega a rodar", () => {
  it("não confunde uma versão nova do site com falta de internet", async () => {
    expect(await attempt(async () => { throw new UnrecognizedActionError("Server Action was not found"); })).toEqual({ ok: false, error: OUTDATED });
    expect(await attempt(async () => { throw new TypeError("Failed to fetch"); })).toEqual({ ok: false, error: OFFLINE });
    expect(await attempt(async () => ({ ok: true, data: 7 }))).toEqual({ ok: true, data: 7 });
  });

  it("com a sessão vencida, deixa o Next levar para o login", async () => {
    await expect(attempt(async () => redirect("/entrar"))).rejects.toThrow("NEXT_REDIRECT");
  });

  it("só oferece recarregar quando isso resolve", () => {
    const html = (error: string) => renderToStaticMarkup(createElement(FormError, null, error));
    expect(html(OUTDATED)).toMatch(/<button type="button".*Recarregar a página<\/button>/);
    expect(html(OFFLINE)).not.toContain("<button");
  });
});
