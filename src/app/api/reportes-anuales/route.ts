import { NextResponse } from "next/server";
import { getSessionRole } from "@/lib/session-access";
import { armarLibro } from "@/lib/reportes-anuales/armar";
import { fechaLima, leerFiltro, permisosDe } from "@/lib/reportes-anuales/filtro";
import { leerBase, leerMeses } from "@/lib/reportes-anuales/leer";
import { escribirLibro, nombreArchivo } from "@/lib/reportes-anuales/xlsx";

export const runtime = "nodejs";
/** Lee mes por mes las tres sedes: puede tardar bastante más que una pantalla. */
export const maxDuration = 120;

/**
 * GET /api/reportes-anuales?sede=todas&desde=2026-01&hasta=2026-12 — el Excel de la reunión anual de socios.
 * Solo dirección, solo lectura. Se arma en memoria y se entrega: no queda guardado en ningún lado.
 */
export async function GET(req: Request) {
  const permisos = permisosDe(await getSessionRole());
  if (!permisos) return NextResponse.json({ error: "Solo dirección." }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const f = leerFiltro({ sede: q.get("sede"), desde: q.get("desde"), hasta: q.get("hasta") });
  if (!f.ok) return NextResponse.json({ error: f.error }, { status: 400 });
  try {
    const ahora = new Date(), hoy = fechaLima(ahora);
    const base = await leerBase(f.filtro, permisos, hoy);
    const libro = armarLibro(base, await leerMeses(f.filtro, permisos, hoy), f.filtro, permisos);
    const buf = await escribirLibro(libro, ahora.toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" }));
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${nombreArchivo(hoy)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    // Solo el mensaje: el error completo podría arrastrar filas de planilla a los logs.
    console.error("[reportes-anuales] failed:", e instanceof Error ? e.message : "error");
    return NextResponse.json({ error: "No se pudo armar el Excel. Intenta de nuevo." }, { status: 500 });
  }
}
