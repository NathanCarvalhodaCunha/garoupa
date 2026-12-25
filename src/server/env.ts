import { z } from "zod";

const blank = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());

const postgresUrl = z.string().regex(/^postgres(ql)?:\/\//, "precisa começar com postgres://");

const schema = z.object({
  /** Sem ela, o Garoupa usa um Postgres embutido, gravado em .data/. */
  DATABASE_URL: optional(postgresUrl),
  /** Conexão direta, sem pooler, usada só para atualizar as tabelas. O Neon e a Vercel criam esta sozinhos. */
  DATABASE_URL_UNPOOLED: optional(postgresUrl),
  BETTER_AUTH_SECRET: optional(z.string().min(32, "precisa ter pelo menos 32 caracteres")),
  /** Endereço público, como https://financas.exemplo.com. */
  APP_URL: optional(z.url()),
  APP_TIMEZONE: z.preprocess(blank, z.string().default("America/Sao_Paulo")),
  /** "abertos" deixa qualquer pessoa criar conta; "fechados" bloqueia novos cadastros. */
  CADASTROS: z.preprocess(blank, z.enum(["abertos", "fechados"]).default("abertos")),
  /** smtp://usuario:senha@servidor:587 */
  SMTP_URL: optional(z.string().regex(/^smtps?:\/\//, "precisa começar com smtp:// ou smtps://")),
  EMAIL_FROM: optional(z.string()),
  LOCAL_DB_DIR: z.preprocess(blank, z.string().default(".data")),
  /** O que a página "Recuperar senha" manda rodar. A imagem do Docker troca pelo comando dela. */
  COMANDO_SENHA: z.preprocess(blank, z.string().default("npm run senha -- voce@exemplo.com")),
  VERCEL: optional(z.string()),
  VERCEL_URL: optional(z.string()),
  VERCEL_PROJECT_PRODUCTION_URL: optional(z.string()),
  NODE_ENV: z.string().default("development"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuração inválida. Confira o arquivo .env:\n${problems}`);
  }
  cached = parsed.data;
  if (cached.VERCEL && !cached.DATABASE_URL) {
    throw new Error("Na Vercel o banco embutido não funciona, porque o disco é apagado. Defina DATABASE_URL.");
  }
  return cached;
}

/** Endereço público do site, sem barra no fim. Nulo quando é só uso local. */
export function publicUrl(): string | null {
  const { APP_URL, VERCEL_PROJECT_PRODUCTION_URL } = env();
  if (APP_URL) return new URL(APP_URL).origin;
  return VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : null;
}

/** Recuperar senha por e-mail exige saber para onde o link aponta. */
export const emailConfigured = (): boolean => Boolean(env().SMTP_URL && env().EMAIL_FROM && publicUrl());
