import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { getToday } from "@/lib/utils";
import { accesoB2B, documentoB2B, motivoNoExportableB2B } from "@/lib/cotizador/b2b";
import { leerB2B } from "@/lib/cotizador/b2b-sql";
import { respuestaDocumento } from "@/lib/cotizador/respuesta";
import { faltaMigracion } from "@/lib/cotizador/sql";

const sql = neon(process.env.DATABASE_URL!);

export const runtime = "nodejs";

/** GET /api/cotizaciones/b2b/[id]?formato=word|pdf — la cotización B2B de Atelier para el cliente. Nunca lleva costos. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!accesoB2B(await getSessionRole())) return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  const { id } = await params;
  try {
    const f = await leerB2B(sql, id);
    if (!f) return NextResponse.json({ error: "No encuentro esa cotización." }, { status: 404 });
    const no = motivoNoExportableB2B(f, getToday());
    if (no) return NextResponse.json({ error: no }, { status: 409 });
    return await respuestaDocumento(documentoB2B(f), f.cliente, new URL(req.url).searchParams.get("formato") === "pdf");
  } catch (e) {
    if (faltaMigracion(e)) return NextResponse.json({ error: "El cotizador de Atelier todavía no está activado." }, { status: 503 });
    console.error("[cotizaciones-b2b] documento:", e);
    return NextResponse.json({ error: "No se pudo armar el documento." }, { status: 500 });
  }
}
