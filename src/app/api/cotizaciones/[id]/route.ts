import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { getToday } from "@/lib/utils";
import { accesoCotizador, motivoNoExportable } from "@/lib/cotizador/reglas";
import { faltaMigracion, leerCotizacion } from "@/lib/cotizador/sql";
import { documentoCotizacion } from "@/lib/cotizador/documento";
import { respuestaDocumento } from "@/lib/cotizador/respuesta";

const sql = neon(process.env.DATABASE_URL!);

export const runtime = "nodejs";

/**
 * GET /api/cotizaciones/[id]?formato=word|pdf&precio=detallado — la cotización para el cliente (27-dic-2026). Cada administradora, solo
 * las de su sede. No sale si está por aprobar o con un precio sin autorizar.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = accesoCotizador(await getSessionRole());
  if (!a) return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  try {
    const f = await leerCotizacion(sql, id, a.sedes);
    if (!f) return NextResponse.json({ error: "No encuentro esa cotización." }, { status: 404 });
    const no = motivoNoExportable({ estado: f.estado, precio: f.precio, sugerido: f.sugerido, minimo: f.minimo, aprobada: f.aprobacion === "aprobada", colaborador: !!f.interno.colaborador, validaHasta: f.validaHasta }, getToday());
    if (no) return NextResponse.json({ error: no }, { status: 409 });
    return await respuestaDocumento(documentoCotizacion(f, q.get("precio") === "detallado"), f.cliente, q.get("formato") === "pdf");
  } catch (e) {
    if (faltaMigracion(e)) return NextResponse.json({ error: "El cotizador todavía no está activado." }, { status: 503 });
    console.error("[cotizaciones] documento:", e);
    return NextResponse.json({ error: "No se pudo armar el documento." }, { status: 500 });
  }
}
