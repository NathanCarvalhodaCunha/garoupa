import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { eq, lt, sql } from "drizzle-orm";
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from "../domain/password";
import { getDb, type Db } from "./db/client";
import * as schema from "./db/schema";
import { emailConfigured, env, publicUrl } from "./env";
import { isPrivateHost } from "./hosts";
import { sendMailLater } from "./mail";

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;
/** O maior endereço que um servidor de e-mail entrega (RFC 5321). */
const EMAIL_MAX = 254;

interface Limit {
  most: number;
  /** Em segundos. */
  every: number;
}
/** Vale por e-mail no login, somando todos os IPs, e por aparelho conectado quando a senha é pedida de novo. */
const PASSWORD_TRIES: Limit = { most: 20, every: 15 * MINUTE };
/** Cartas de nova senha. Sem limite, daria para encher a caixa de alguém e gastar a cota de envio de quem cuida do site. */
const LETTERS_TO_ONE: Limit = { most: 5, every: 60 * MINUTE };
const LETTERS_TO_ALL: Limit = { most: 100, every: DAY };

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

type Counted = "login" | "aparelho" | "carta" | "cartas";
const attemptKey = (what: Counted, who: string) => createHash("sha256").update(`${what}:${who.trim().toLowerCase()}`).digest("hex");

/** Conta antes de agir, para pedidos simultâneos não escaparem do limite. */
async function within({ most, every }: Limit, db: Db, what: Counted, who: string, now = new Date()): Promise<boolean> {
  const t = schema.loginAttempt;
  const expired = sql`${t.startedAt} < ${new Date(now.getTime() - every * 1000).toISOString()}::timestamptz`;
  const [row] = await db
    .insert(t)
    .values({ key: attemptKey(what, who), count: 1, startedAt: now })
    .onConflictDoUpdate({
      target: t.key,
      set: {
        count: sql`case when ${expired} then 1 else ${t.count} + 1 end`,
        startedAt: sql`case when ${expired} then excluded.started_at else ${t.startedAt} end`,
      },
    })
    .returning({ count: t.count });
  return row.count <= most;
}

export const allowLogin = (db: Db, email: string, now?: Date): Promise<boolean> => within(PASSWORD_TRIES, db, "login", email, now);

async function countLetter(db: Db, email: string): Promise<void> {
  if (!(await within(LETTERS_TO_ONE, db, "carta", email))) throw new Error(`já foram ${LETTERS_TO_ONE.most} para a mesma pessoa na última hora`);
  if (!(await within(LETTERS_TO_ALL, db, "cartas", ""))) throw new Error(`já foram ${LETTERS_TO_ALL.most} nas últimas 24 horas`);
}

const tooMany = (message: string) => new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_ATTEMPTS", message });

/** Trocada a senha, os links de nova senha que ainda não foram usados deixam de valer. */
const dropResetLinks = (db: Db, userId: string) => db.delete(schema.verification).where(eq(schema.verification.value, userId));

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
  // Sem os caracteres que não aparecem ou viram o texto do avesso. O \u200d fica: é ele que junta os emojis.
  const value = String(name ?? "").replace(/\s+/g, " ").replace(/(?!\u200d)[\p{Cc}\p{Cf}]/gu, "").trim();
  if (value.replaceAll("\u200d", "").length < 2) throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Diga como quer ser chamado, com pelo menos 2 letras." });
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
        sendResetPassword: async ({ user, token }: { user: { email: string }; token: string }) => {
          // Sem esperar o envio: pela demora, daria para descobrir quais e-mails têm conta.
          sendMailLater({
            to: user.email,
            subject: "Criar uma nova senha no Garoupa",
            // O link sai de APP_URL, nunca do endereço do pedido, que pode ser forjado. O nome fica de fora porque qualquer um
            // cria conta com o e-mail de outra pessoa, e no lugar do nome poria um recado falso em nosso nome.
            text: `Olá!\n\nPara escolher uma nova senha no Garoupa, abra este link em até 1 hora:\n${site}/redefinir-senha?token=${token}\n\nSe não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.`,
          }, () => countLetter(db, user.email));
        },
      }),
      onPasswordReset: async ({ user }) => void (await dropResetLinks(db, user.id)),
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
        const { path, body } = ctx;
        const email = String(body?.email ?? "");
        if (path === "/sign-in/email" && !(await allowLogin(db, email))) throw tooMany("Muitas tentativas com este e-mail. Espere 15 minutos e tente de novo.");
        if (path === "/sign-up/email" && email.length > EMAIL_MAX) throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "E-mail longo demais." });
        // Logo depois do login, a biblioteca exclui a conta sem pedir a senha. Aqui ela é pedida sempre.
        if (path === "/delete-user" && !body?.password) throw new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Falta a senha." });
        const chosen = path === "/sign-up/email" ? body?.password : ["/change-password", "/reset-password"].includes(path) ? body?.newPassword : null;
        if (typeof chosen === "string") {
          const problem = passwordProblem(chosen, email);
          if (problem) throw new APIError("BAD_REQUEST", { code: "WEAK_PASSWORD", message: problem });
        }
        if (path === "/change-password" || path === "/delete-user") {
          // Quem pegou um aparelho aberto não pode usar estas telas para adivinhar a senha, nem trocando de rede.
          const device = await getSessionFromCtx(ctx);
          if (device && !(await within(PASSWORD_TRIES, db, "aparelho", device.session.id))) throw tooMany("Muitas tentativas de senha. Espere 15 minutos e tente de novo.");
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const { newSession, session, returned } = ctx.context;
        if (ctx.path === "/change-password" && session && !isAPIError(returned)) await dropResetLinks(db, session.user.id);
        if (ctx.path !== "/sign-in/email" || !newSession) return;
        await db.delete(schema.loginAttempt).where(eq(schema.loginAttempt.key, attemptKey("login", newSession.user.email)));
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
