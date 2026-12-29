import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { armarTarjetas, tarjetasCompletas, tarjetasDeSeccion } from "@/lib/recetario";
import { leerFuentesRecetario } from "@/lib/recetario-sql";
import { recetarioWord, recetaWord } from "@/lib/recetario-word";

const sql = neon(process.env.DATABASE_URL!);

export const runtime = "nodejs";
export const maxDuration = 60;

/** «Bebidas» → «BEB»: para el código del documento. */
const codigoDe = (s: string) => s.normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "GEN";

/**
 * El recetario de cocina en Word (27-nov-2026), con las mismas recetas con que se costea. Solo dirección.
 * ?receta=<ref> una receta suelta · ?seccion=Bebidas una sección de las cafeterías · ?completo=1 todas las recetas.
 */
export async function GET(req: Request) {
  const role = await getSessionRole();
  if (role?.kind !== "full") return NextResponse.json({ error: "Solo dirección." }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const leer = (k: string) => (q.get(k) ?? "").trim().slice(0, 120);
  const receta = leer("receta");
  const seccion = leer("seccion");
  if (!receta && !seccion && !q.get("completo")) return NextResponse.json({ error: "Elige una receta o una sección." }, { status: 400 });
  try {
    const fuentes = await leerFuentesRecetario(sql);
    const todas = armarTarjetas(fuentes);
    const fecha = new Date().toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, "-");
    let buf: Buffer;
    let nombre: string;
    if (receta) {
      const ref = fuentes.find((f) => f.ref === receta)?.ref ?? fuentes.find((f) => f.claves.includes(receta))?.ref;
      const x = todas.find((y) => y.ref === ref);
      if (!x) return NextResponse.json({ error: "Esa receta todavía no tiene ingredientes en el sistema." }, { status: 404 });
      buf = await recetaWord(x, fecha);
      nombre = `Receta_${x.nombre}`;
    } else if (seccion) {
      const xs = tarjetasDeSeccion(todas, seccion);
      if (xs.length === 0) return NextResponse.json({ error: "Esa sección no tiene recetas." }, { status: 404 });
      buf = await recetarioWord({ titulo: `Recetario de ${seccion}`, subtitulo: "Fonavi · Centro", codigo: `FT-CAF-${codigoDe(seccion)}-01` }, xs, fecha);
      nombre = `Recetario_${seccion}`;
    } else {
      buf = await recetarioWord({ titulo: "Recetario completo", subtitulo: "Atelier · Fonavi · Centro", codigo: "FT-YAYIS-01" }, tarjetasCompletas(todas), fecha);
      nombre = "Recetario_completo";
    }
    const archivo = `${fecha}_${nombre.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/_+$/, "")}.docx`;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="recetario.docx"; filename*=UTF-8''${encodeURIComponent(archivo)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[recetario] failed:", e);
    return NextResponse.json({ error: "No se pudo armar el recetario." }, { status: 500 });
  }
}
