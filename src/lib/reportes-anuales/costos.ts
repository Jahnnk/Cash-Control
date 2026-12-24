/**
 * Reportes anuales · hoja 7 (costos y precios de productos). Puro.
 * Junta la carta de las cafeterías (getCarta) con los productos de Atelier (armarCartaAtelier): lo de Atelier que
 * también está en la carta sale una sola vez.
 */

import { margen } from "@/lib/precios-sugeridos";
import { r4 } from "./tipos";

export type ProductoDeCarta = { ref: string; nombre: string; seccion: string | null; origen: string | null; precio: number | null; costo: number; costoInsumos: number | null; estado: string; actualizado: string | null };
export type ProductoDeAtelier = { ref: string; /** Su ref en la carta, si se vende al público. */ cartaRef: string | null; nombre: string; categoria: string | null; costo: number; interno: number | null; b2b: number | null; publico: number | null; actualizado: string | null };

export type FilaCosto = {
  ref: string; producto: string; categoria: string | null; origen: "Atelier" | "Cafeterías"; tipo: string;
  costoInsumos: number | null; interno: number | null; b2b: number | null; publico: number | null;
  margenAtelier: number | null; margenB2B: number | null; margenCafeteria: number | null;
  actualizado: string | null; activo: boolean; estado: string;
};

const positivo = (n: number | null | undefined) => (n != null && n > 0 ? r4(n) : null);
const TIPO: Record<string, string> = { Cafetería: "Se prepara en la cafetería", Externo: "Reventa" };

export function filasCostos(carta: ProductoDeCarta[], atelier: ProductoDeAtelier[]): FilaCosto[] {
  const porRef = new Map(carta.map((c) => [c.ref, c]));
  const usados = new Set<string>();
  const deAtelier = atelier.map((a): FilaCosto => {
    const c = a.cartaRef ? porRef.get(a.cartaRef) : undefined;
    if (c) usados.add(c.ref);
    const costoInsumos = positivo(a.costo), interno = positivo(a.interno), b2b = positivo(a.b2b), publico = positivo(a.publico);
    return {
      ref: a.ref, producto: a.nombre, categoria: a.categoria ?? c?.seccion ?? null, origen: "Atelier", tipo: "Lo hace Atelier", costoInsumos, interno, b2b, publico,
      margenAtelier: margen(interno, costoInsumos), margenB2B: margen(b2b, costoInsumos), margenCafeteria: margen(publico, interno),
      actualizado: [a.actualizado, c?.actualizado ?? null].filter((x): x is string => x !== null).sort().at(-1) ?? null,
      activo: c?.estado === "En carta", estado: c?.estado ?? "No está en la carta",
    };
  });
  const deCafeteria = carta.filter((c) => !usados.has(c.ref)).map((c): FilaCosto => {
    const esAtelier = c.ref.startsWith("AT-");
    const costo = positivo(c.costo), publico = positivo(c.precio);
    const costoInsumos = esAtelier ? positivo(c.costoInsumos) : costo;
    const interno = esAtelier ? costo : null;
    return {
      ref: c.ref, producto: c.nombre, categoria: c.seccion, origen: esAtelier ? "Atelier" : "Cafeterías", tipo: esAtelier ? "Lo hace Atelier" : TIPO[c.origen ?? ""] ?? "Se prepara en la cafetería",
      costoInsumos, interno, b2b: null, publico,
      margenAtelier: margen(interno, costoInsumos), margenB2B: null, margenCafeteria: margen(publico, costo),
      actualizado: c.actualizado, activo: c.estado === "En carta", estado: c.estado,
    };
  });
  return [...deAtelier, ...deCafeteria];
}

/** Productos activos en la carta sin costo, o con un costo que se come el precio. */
export type ProductoPorRevisar = { producto: string; problema: string; diferencia: number | null };
export function productosPorRevisar(filas: FilaCosto[]): ProductoPorRevisar[] {
  return filas.filter((f) => f.activo).flatMap((f): ProductoPorRevisar[] => {
    const costo = f.origen === "Atelier" ? f.interno ?? f.costoInsumos : f.costoInsumos;
    if (f.costoInsumos === null) return [{ producto: f.producto, problema: "Sin costo de insumos", diferencia: null }];
    if (f.publico === null) return [{ producto: f.producto, problema: "Sin precio al público", diferencia: null }];
    if (costo !== null && costo >= f.publico) return [{ producto: f.producto, problema: "El costo es mayor o igual al precio al público", diferencia: r4(costo - f.publico) }];
    if (f.interno !== null && f.costoInsumos >= f.interno) return [{ producto: f.producto, problema: "El costo es mayor o igual al precio interno", diferencia: r4(f.costoInsumos - f.interno) }];
    return [];
  });
}
