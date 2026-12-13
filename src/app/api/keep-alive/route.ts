/**
 * Keep-alive APAGADO (13-dic-2026, pedido de Jahnn).
 *
 * Antes hacía un SELECT 1 para mantener Neon despierta de 8 AM a 8 PM, y
 * eso gastaba ~90 de las 100 CU-horas/mes del plan Free. Ahora responde OK
 * SIN tocar la base, para que el cron externo (cron-job.org), que sigue
 * llamando, no gaste ni reporte errores. No volver a consultar la base
 * aquí: ver AGENTS.md sección "Keep-Alive Cron".
 *
 * Requiere header `x-keep-alive-token` o querystring `?token=...`
 * que matchee `process.env.KEEP_ALIVE_TOKEN`.
 */
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const esperado = process.env.KEEP_ALIVE_TOKEN;
  const token =
    new URL(request.url).searchParams.get("token") ?? request.headers.get("x-keep-alive-token");

  if (!esperado || token !== esperado) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ ok: true, skipped: true, reason: "Keep-alive apagado para no gastar Neon" });
}
