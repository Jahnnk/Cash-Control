import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { getToday } from "@/lib/utils";
import { accesoCotizador, motivoNoExportable, nombreArchivo } from "@/lib/cotizador/reglas";
import { faltaMigracion, leerCotizacion } from "@/lib/cotizador/sql";
import { documentoCotizacion } from "@/lib/cotizador/documento";

const sql = neon(process.env.DATABASE_URL!);

export const runtime = "nodejs";

/**
 * GET /api/cotizaciones/[id]?formato=word|pdf — la cotización para el cliente (27-dic-2026). Cada administradora, solo
 * las de su sede. No sale si está por aprobar o con un precio sin autorizar.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = accesoCotizador(await getSessionRole());
  if (!a) return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  const { id } = await params;
  const pdf = new URL(req.url).searchParams.get("formato") === "pdf";
  try {
    const f = await leerCotizacion(sql, id, a.sedes);
    if (!f) return NextResponse.json({ error: "No encuentro esa cotización." }, { status: 404 });
    const no = motivoNoExportable({ estado: f.estado, precio: f.precio, minimo: f.minimo, aprobada: f.aprobacion === "aprobada", validaHasta: f.validaHasta }, getToday());
    if (no) return NextResponse.json({ error: no }, { status: 409 });
    const d = documentoCotizacion(f);
    const buf = pdf ? (await import("@/lib/cotizador/pdf")).cotizacionPdf(d) : await (await import("@/lib/cotizador/word")).cotizacionWord(d);
    const archivo = nombreArchivo(f.numero, f.cliente, pdf ? "pdf" : "docx");
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${f.numero}.${pdf ? "pdf" : "docx"}"; filename*=UTF-8''${encodeURIComponent(archivo).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (faltaMigracion(e)) return NextResponse.json({ error: "El cotizador todavía no está activado." }, { status: 503 });
    console.error("[cotizaciones] documento:", e);
    return NextResponse.json({ error: "No se pudo armar el documento." }, { status: 500 });
  }
}
