import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CategoryBadge } from "@/components/ui/basics";

const draw = (icon: string) => renderToStaticMarkup(createElement(CategoryBadge, { category: { icon, color: "mico" } }));

it("um ícone que não existe vira a etiqueta, mesmo com o nome de algo que todo objeto tem", () => {
  const tag = draw("tag");
  expect(tag).toContain("<svg");
  for (const name of ["", "nao-existe", "constructor", "toString", "__proto__", "hasOwnProperty"]) expect(draw(name)).toBe(tag);
  expect(draw("bike")).not.toBe(tag);
});
