import { exportCsv, exportJson } from "@/server/services/export";
import { getCtx } from "@/server/session";

export async function GET(request: Request) {
  const ctx = await getCtx();
  const json = new URL(request.url).searchParams.get("formato") === "json";
  const body = json ? JSON.stringify(await exportJson(ctx), null, 2) : await exportCsv(ctx);
  return new Response(body, {
    headers: {
      "content-type": json ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="garoupa-${ctx.today}.${json ? "json" : "csv"}"`,
      "cache-control": "private, no-store",
    },
  });
}
