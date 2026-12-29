/** Lee todas las recetas (Atelier: sistema y Excel; cafeterías) para el recetario de cocina (29-dic-2026). */

import { leerCambiosCarta, leerCatalogoCafeteria } from "@/lib/carta-sql";
import { leerCatalogo, type Sql } from "@/lib/catalogo-costos-sql";
import type { FuenteReceta } from "@/lib/recetario";
import { refDeReceta } from "@/lib/recetas";

export async function leerFuentesRecetario(sql: Sql): Promise<FuenteReceta[]> {
  const [atelier, cafe, cambios, archivadas] = await Promise.all([
    leerCatalogo(sql, 1), leerCatalogoCafeteria(sql), leerCambiosCarta(sql),
    (sql`SELECT ref FROM recetas_archivadas` as unknown as Promise<{ ref: string }[]>).catch(() => []),
  ]);
  const arch = new Set(archivadas.map((a) => a.ref));
  // Producto creado en la carta (AT-S…) → su receta de Atelier: las cafeterías lo usan por la ref de la carta.
  const deCarta = new Map<string, string[]>();
  for (const c of cambios) {
    const r = c.nuevo && c.receta?.tipo === "atelier" ? c.receta.recetaRef : null;
    if (r) deCarta.set(r, [...(deCarta.get(r) ?? []), c.ref]);
  }
  const claves = (ref: string, reemplaza: string | null) => {
    const propias = [ref, ...(reemplaza ? [reemplaza] : [])];
    return [...propias, ...propias.flatMap((k) => deCarta.get(k) ?? [])];
  };
  return [
    ...atelier.recetas.map((r): FuenteReceta => ({
      ref: refDeReceta(r.id), claves: [...claves(refDeReceta(r.id), r.reemplaza), `ATR:${r.id}`], nombre: r.nombre,
      categoria: r.categoria ?? atelier.excel.find((x) => x.ref === r.reemplaza)?.categoria ?? null,
      tipo: r.tipo, detalle: r.detalle, sede: "Atelier", archivada: arch.has(refDeReceta(r.id)),
    })),
    // Las que siguen siendo del Excel, si traen sus ingredientes.
    ...atelier.efectivo.filter((i) => i.tipo !== "insumo" && i.origen !== "sistema" && (i.detalle?.ingredientes.length ?? 0) > 0).map((i): FuenteReceta => ({
      ref: i.ref, claves: claves(i.ref, null), nombre: i.nombre, categoria: i.categoria,
      tipo: i.unidad === "und" ? "producto" : "preparacion", detalle: i.detalle!, sede: "Atelier", archivada: arch.has(i.ref),
    })),
    ...cafe.recetas.map((r): FuenteReceta => ({
      ref: refDeReceta(r.id), claves: claves(refDeReceta(r.id), r.reemplaza), nombre: r.nombre, categoria: r.categoria,
      tipo: r.tipo, detalle: r.detalle, sede: "Cafeterías", archivada: arch.has(refDeReceta(r.id)),
    })),
  ];
}
