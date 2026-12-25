import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/server/db/client";
import { reasonOf } from "@/server/db/errors";

/** Para monitoramento: responde 200 quando o banco responde. */
export async function GET() {
  await connection();
  try {
    await (await getDb()).execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Banco fora do ar.", reasonOf(error));
    return Response.json({ ok: false }, { status: 503 });
  }
}
