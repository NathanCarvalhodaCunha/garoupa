import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Tela e ação chegam aos dados pelos serviços, que recebem o `Ctx` e filtram pela pessoa logada.
    files: ["src/app/**", "src/components/**", "src/server/actions/**", "src/server/page.ts"],
    ignores: ["src/app/api/saude/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/db/client", "**/db/schema"], message: "Use um serviço de src/server/services, que filtra pela pessoa logada." }] }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
