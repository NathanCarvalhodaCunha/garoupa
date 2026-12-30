import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { env } from "../env";
import { hideValuesInErrors } from "./errors";
import * as schema from "./schema";

hideValuesInErrors();

/** Mesmo tipo para o Postgres embutido e o de produção: o resto do código não sabe qual é. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

const shared = globalThis as unknown as { garoupaDb?: Promise<Db> };

/** Conecta na primeira consulta e reaproveita a conexão, inclusive entre recargas do modo dev. */
export function getDb(): Promise<Db> {
  shared.garoupaDb ??= connect().catch((error) => {
    shared.garoupaDb = undefined;
    throw error;
  });
  return shared.garoupaDb;
}

async function connect(): Promise<Db> {
  const url = env().DATABASE_URL;
  return url ? connectPostgres(url) : connectLocal(path.resolve(env().LOCAL_DB_DIR));
}

/**
 * O `pg` já confere o certificado inteiro em "require", mas avisa a cada conexão que isso vai
 * mudar. Pedir "verify-full" deixa escrito o que ele faz hoje.
 */
export const strictSsl = (url: string): string =>
  /[?&]uselibpqcompat=true(&|$)/.test(url) ? url : url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, "$1verify-full");

async function connectPostgres(url: string): Promise<Db> {
  const [{ drizzle }, { Pool }] = await Promise.all([import("drizzle-orm/node-postgres"), import("pg")]);
  const { VERCEL } = env();
  // Na Vercel cada visita pode abrir um processo novo: lá as tabelas são atualizadas no deploy.
  if (!VERCEL) await migratePostgres(url);
  const pool = new Pool({ connectionString: strictSsl(url), max: VERCEL ? 3 : 10 });
  // Uma conexão ociosa que cai não pode derrubar o servidor; a próxima consulta abre outra.
  pool.on("error", (error) => console.error("Conexão ociosa com o banco caiu:", error.message));
  return drizzle(pool, { schema }) as unknown as Db;
}

/** Cria ou atualiza as tabelas. A trava faz dois processos iniciando juntos esperarem a vez. */
export async function migratePostgres(url: string): Promise<void> {
  const [{ drizzle }, { migrate }, { Client }] = await Promise.all([import("drizzle-orm/node-postgres"), import("drizzle-orm/node-postgres/migrator"), import("pg")]);
  const client = new Client({ connectionString: strictSsl(url) });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(8811042)");
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
  } finally {
    await client.end();
  }
}

/** Fecha a conexão ao fim de um script. */
export async function closeDb(): Promise<void> {
  const client = ((await shared.garoupaDb) as unknown as { $client: { close?: () => Promise<void>; end?: () => Promise<void> } } | undefined)?.$client;
  await (client?.close ? client.close() : client?.end?.());
}

async function connectLocal(dir: string): Promise<Db> {
  mkdirSync(dir, { recursive: true });
  lock(path.join(dir, "em-uso.pid"));
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const db = drizzle(await PGlite.create(path.join(dir, "banco")), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}

/**
 * O banco embutido aceita um processo por vez; dois abrindo a mesma pasta
 * corromperiam os dados. Um arquivo com o número do processo evita isso.
 */
function lock(file: string): void {
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, "utf8"));
    if (pid && pid !== process.pid && isRunning(pid)) {
      throw new Error(
        `O banco local já está aberto por outro processo (número ${pid}). ` +
          `Feche o Garoupa que está rodando e tente de novo. Se não houver nenhum, apague ${file}.`,
      );
    }
  }
  writeFileSync(file, String(process.pid));
  process.once("exit", () => {
    try {
      if (readFileSync(file, "utf8") === String(process.pid)) rmSync(file);
    } catch {
      // O arquivo já foi embora; não há o que liberar.
    }
  });
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Banco vazio na memória, já migrado. Usado nos testes. */
export async function createMemoryDb(): Promise<Db> {
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const db = drizzle(await PGlite.create(), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}
