import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { eq, lt, sql } from "drizzle-orm";
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from "../domain/password";
import { getDb, type Db } from "./db/client";
import * as schema from "./db/schema";
import { emailConfigured, env, publicUrl } from "./env";
import { isPrivateHost } from "./hosts";
import { sendMailLater } from "./mail";

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;
/** Tentativas de senha por e-mail a cada 15 minutos, somando todos os IPs. */
const LOGIN_ATTEMPTS = 20;
const LOGIN_WINDOW_MS = 15 * MINUTE * 1000;

/**
 * Chave que assina os cookies. No uso local ela é criada na primeira vez e
 * guardada ao lado do banco; com um Postgres de verdade, precisa ser definida.
 */
function secret(): string {
  const { BETTER_AUTH_SECRET, DATABASE_URL, LOCAL_DB_DIR } = env();
  if (BETTER_AUTH_SECRET) return BETTER_AUTH_SECRET;
  if (DATABASE_URL) {
    throw new Error("Defina BETTER_AUTH_SECRET no .env. Para gerar uma: node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"");
  }
  const dir = path.resolve(LOCAL_DB_DIR);
  const file = path.join(dir, "segredo");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, randomBytes(32).toString("base64url"), { mode: 0o600 });
  }
  return readFileSync(file, "utf8").trim();
}

const attemptKey = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** Conta a tentativa antes de conferir a senha, para pedidos simultâneos não escaparem do limite. */
export async function allowLogin(db: Db, email: string, now = new Date()): Promise<boolean> {
  const t = schema.loginAttempt;
  const expired = sql`${t.startedAt} < ${new Date(now.getTime() - LOGIN_WINDOW_MS).toISOString()}::timestamptz`;
  const [row] = await db
    .insert(t)
    .values({ key: attemptKey(email), count: 1, startedAt: now })
    .onConflictDoUpdate({
      target: t.key,
      set: {
        count: sql`case when ${expired} then 1 else ${t.count} + 1 end`,
        startedAt: sql`case when ${expired} then excluded.started_at else ${t.startedAt} end`,
      },
    })
    .returning({ count: t.count });
  return row.count <= LOGIN_ATTEMPTS;
}

/** Limpa o que já venceu. Roda a cada login, para não precisar de tarefa agendada. */
async function sweep(db: Db): Promise<void> {
  const yesterday = new Date(Date.now() - DAY * 1000);
  await Promise.all([
    db.delete(schema.session).where(lt(schema.session.expiresAt, new Date())),
    db.delete(schema.verification).where(lt(schema.verification.expiresAt, new Date())),
    db.delete(schema.loginAttempt).where(lt(schema.loginAttempt.startedAt, yesterday)),
    db.delete(schema.rateLimit).where(lt(schema.rateLimit.lastRequest, yesterday.getTime())),
  ]);
}

function cleanName(name: unknown): string {
  const value = String(name ?? "").replace(/\s+/g, " ").trim();
  if (value.length < 2) throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Diga como quer ser chamado, com pelo menos 2 letras." });
  if (value.length > 80) throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Use um nome com até 80 letras." });
  return value;
}

export function createAuth(db: Db) {
  const site = publicUrl();
  return betterAuth({
    appName: "Garoupa",
    secret: secret(),
    database: drizzleAdapter(db, { provider: "pg", schema }),
    baseURL: site ?? { allowedHosts: ["localhost", "localhost:*"], fallback: "http://localhost:3000", protocol: "http" },
    trustedOrigins: (request) => {
      // Uso local: vale o mesmo endereço que a pessoa abriu, desde que seja de casa.
      const host = request?.headers.get("host");
      const preview = env().VERCEL_URL;
      return [host && isPrivateHost(host) ? `http://${host}` : null, preview ? `https://${preview}` : null];
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: env().CADASTROS === "fechados",
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 60 * MINUTE,
      revokeSessionsOnPasswordReset: true,
      ...(emailConfigured() && {
        sendResetPassword: async ({ user, token }: { user: { name: string; email: string }; token: string }) => {
          // Sem esperar o envio: pela demora, daria para descobrir quais e-mails têm conta.
          sendMailLater({
            to: user.email,
            subject: "Criar uma nova senha no Garoupa",
            // O link sai de APP_URL, nunca do endereço do pedido, que pode ser forjado.
            text: `Olá, ${user.name}.\n\nPara escolher uma nova senha, abra este link em até 1 hora:\n${site}/redefinir-senha?token=${token}\n\nSe não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.`,
          });
        },
      }),
    },
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    user: {
      deleteUser: { enabled: true },
      changeEmail: { enabled: false },
    },
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, name: cleanName(user.name), image: null } }) },
        update: {
          before: async (user) => ({
            data: { ...user, ...("name" in user && { name: cleanName(user.name) }), ...("image" in user && { image: null }) },
          }),
        },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: MINUTE,
      max: 120,
      customRules: {
        "/sign-in/email": { window: MINUTE, max: 10 },
        "/sign-up/email": { window: 10 * MINUTE, max: 10 },
        "/request-password-reset": { window: 10 * MINUTE, max: 5 },
        "/reset-password": { window: 10 * MINUTE, max: 10 },
        "/change-password": { window: MINUTE, max: 5 },
        "/delete-user": { window: MINUTE, max: 5 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && !(await allowLogin(db, String(ctx.body?.email ?? "")))) {
          throw new APIError("TOO_MANY_REQUESTS", {
            code: "TOO_MANY_ATTEMPTS",
            message: "Muitas tentativas com este e-mail. Espere 15 minutos e tente de novo.",
          });
        }
        const chosen = ctx.path === "/sign-up/email" ? ctx.body?.password : ["/change-password", "/reset-password"].includes(ctx.path) ? ctx.body?.newPassword : null;
        if (typeof chosen === "string") {
          const problem = passwordProblem(chosen, String(ctx.body?.email ?? ""));
          if (problem) throw new APIError("BAD_REQUEST", { code: "WEAK_PASSWORD", message: problem });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email" || !ctx.context.newSession) return;
        await db.delete(schema.loginAttempt).where(eq(schema.loginAttempt.key, attemptKey(ctx.context.newSession.user.email)));
        await sweep(db);
      }),
    },
    // Quem ler o banco não consegue montar um link de nova senha a partir dele.
    verification: { storeIdentifier: "hashed" },
    advanced: {
      cookiePrefix: "garoupa",
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
    onAPIError: { errorURL: "/entrar" },
    logger: { level: "error" },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

const shared = globalThis as unknown as { garoupaAuth?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  shared.garoupaAuth ??= getDb().then(createAuth).catch((error) => {
    shared.garoupaAuth = undefined;
    throw error;
  });
  return shared.garoupaAuth;
}
