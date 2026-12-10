/**
 * Carta de Atelier (pedido de Jahnn, 10-dic-2026): todo lo que Atelier vende, con sus tres precios:
 * a las cafeterías (interno, meta 60 %), a clientes B2B (meta 75 %) y al público (lo que cobra la cafetería).
 * Sale de las recetas de Atelier y de sus precios de venta: lo que se crea con «Nueva receta» aparece solo.
 */

import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { METAS, margen } from "@/lib/precios-sugeridos";

/** Lo que trae getPreciosVenta por ref (solo lo que se usa aquí). */
export type PreciosAtelier = { interno?: number; b2b?: number; carta?: number; b2bByte?: { precio: number; mes: string } };

export type Canal = { precio: number; margen: number | null; meta: number | null; enMeta: boolean | null };

export type ProductoAtelier = {
  ref: string;
  nombre: string;
  categoria: string | null;
  costo: number;
  cafeterias: Canal | null;
  b2b: (Canal & { deByte: string | null }) | null;
  /** Precio al público en la carta de las cafeterías; su margen es el de la cafetería, no el de Atelier. */
  publico: number | null;
};

const canal = (precio: number | undefined, costo: number, meta: number): Canal | null => {
  if (!(precio && precio > 0)) return null;
  const m = margen(precio, costo);
  return { precio, margen: m, meta, enMeta: m === null || costo <= 0 ? null : m >= meta - 0.005 };
};

export function armarCartaAtelier(efectivo: CostoPreparacion[], archivadas: Set<string>, precios: Record<string, PreciosAtelier>): ProductoAtelier[] {
  return efectivo
    .filter((i) => i.tipo === "producto" && !archivadas.has(i.ref))
    .map((i) => {
      // Igual que la ficha: lo del Excel que la receta reemplaza, y encima lo de la receta.
      const p: PreciosAtelier = { ...(i.reemplaza ? precios[i.reemplaza] : undefined), ...precios[i.ref] };
      const b2bPrecio = p.b2bByte?.precio ?? p.b2b;
      const b2b = canal(b2bPrecio, i.costo, METAS.margenB2B);
      return {
        ref: i.ref, nombre: i.nombre, categoria: i.categoria, costo: i.costo,
        cafeterias: canal(p.interno, i.costo, METAS.margenInterno),
        b2b: b2b ? { ...b2b, deByte: p.b2bByte ? p.b2bByte.mes : null } : null,
        publico: p.carta && p.carta > 0 ? p.carta : null,
      };
    })
    .sort((a, b) => (a.categoria ?? "~").localeCompare(b.categoria ?? "~", "es") || a.nombre.localeCompare(b.nombre, "es"));
}
