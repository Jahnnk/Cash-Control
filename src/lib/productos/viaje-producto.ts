/**
 * El viaje del producto (pedido de Jahnn, 10-dic-2026): lo que hace Atelier y vende la cafetería, paso a paso.
 *
 *   1. Atelier   — lo hace con sus insumos y se lo vende a la cafetería a precio interno.
 *   2. Cafetería — lo compra (más lo que le agrega: frosting, pecanas) y lo vende al cliente, entero o por porción.
 *   3. Grupo     — las dos juntas: lo que de verdad cuesta en insumos frente a lo que paga el cliente.
 *
 * En cada paso: food cost = costo ÷ precio de venta; margen = 1 − food cost. Motor puro: los datos los trae
 * getViajesProducto (app/actions/viaje-producto.ts).
 */

import type { CostoCarta } from "@/lib/productos/costos-carta";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { costoIngrediente, type RecetaSistema } from "@/lib/recetas";
import { METAS } from "@/lib/precios-sugeridos";

/** Un paso del viaje: lo que cuesta y a cuánto se vende (por unidad vendida). */
export type PasoViaje = { costo: number; precio: number; foodCost: number; margen: number; gana: number };

export type FormatoViaje = {
  /** Ref en la carta (CF-S004, CF-S002, AT-012…). */
  ref: string;
  nombre: string;
  seccion: string | null;
  /** Unidades que salen de UNA unidad de Atelier (8 porciones de una torta; 1 si se vende tal cual). */
  porciones: number;
  /** Lo que la cafetería le paga a Atelier por cada unidad vendida (a precio interno). */
  compra: number;
  /** Lo que agrega la cafetería por unidad vendida (frosting, pecanas, base…); 0 si se vende tal cual. */
  agrega: number;
  /** Cafetería: costo = compra + agrega; precio = el de carta. */
  cafeteria: PasoViaje;
  /** Grupo: costo = insumos de Atelier + lo que agrega la cafetería; precio = el de carta. */
  grupo: PasoViaje;
  /** Lo que paga el cliente por todo lo que sale de una unidad de Atelier (porción × porciones). */
  porUnidadAtelier: number;
  /** Meta de food cost de la cafetería para este formato (55% si casi todo es de Atelier). */
  metaCafeteria: number;
};

export type ViajeProducto = {
  /** El producto de Atelier que viaja (la torta entera, el alfajor…). */
  atRef: string;
  nombre: string;
  /** Atelier: costo = sus insumos; precio = el interno que paga la cafetería. null si falta el costo. */
  atelier: PasoViaje | null;
  formatos: FormatoViaje[];
};

/** Metas para pintar cada paso: Atelier gana 60% (food cost 40%); el Grupo, lo de Atelier en la carta (22%). */
export const META_VIAJE = { atelier: 1 - METAS.margenInterno, grupo: 0.22 } as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
function paso(costo: number, precio: number): PasoViaje {
  const fc = precio > 0 ? costo / precio : 0;
  return { costo: r2(costo), precio: r2(precio), foodCost: fc, margen: 1 - fc, gana: r2(precio - costo) };
}

export type DatosViaje = {
  /** La carta (con costo = precio interno en lo AT-, y costoInsumos = lo que le cuesta a Atelier). */
  carta: CostoCarta[];
  /** Recetas de las cafeterías (business 2): su `reemplaza` es la ref de la carta. */
  recetas: RecetaSistema[];
  /** Lista de costos de las cafeterías: lo de Atelier a precio interno, sus insumos y sus recetas. */
  cafeteria: CostoPreparacion[];
  /** Lo que le cuesta a Atelier en insumos una unidad base de un producto suyo (AT-045, AT-097…). */
  insumosAtelier: (ref: string) => number | null;
  /** Nombre del producto de Atelier (de su receta). */
  nombreAtelier?: (ref: string) => string | null;
};

const esAtelier = (ref: string | null | undefined) => !!ref && /^AT-/i.test(ref);

export function armarViajes(d: DatosViaje): ViajeProducto[] {
  const porRefCafe = new Map<string, CostoPreparacion>();
  for (const i of d.cafeteria) { porRefCafe.set(i.ref, i); if (i.reemplaza) porRefCafe.set(i.reemplaza, i); }
  const cartaPorRef = new Map(d.carta.map((c) => [c.ref, c]));
  const viajes = new Map<string, ViajeProducto>();
  const viajeDe = (atRef: string, nombre: string): ViajeProducto => {
    let v = viajes.get(atRef);
    if (!v) {
      const interno = cartaPorRef.get(atRef)?.costo ?? porRefCafe.get(atRef)?.costo ?? 0;
      const insumos = d.insumosAtelier(atRef);
      v = { atRef, nombre: d.nombreAtelier?.(atRef) || nombre, atelier: interno > 0 && insumos != null && insumos > 0 ? paso(insumos, interno) : null, formatos: [] };
      viajes.set(atRef, v);
    }
    return v;
  };

  // A) Lo que la cafetería arma con algo de Atelier: su receta (torta entera, porción, con frosting…).
  const conReceta = new Set<string>();
  for (const r of d.recetas) {
    const ref = r.reemplaza;
    const c = ref ? cartaPorRef.get(ref) : undefined;
    if (!ref || !c || !c.seccion || !c.precio || c.precio <= 0) continue;
    const lineas = r.detalle.ingredientes.map((g) => {
      const item = g.ref ? porRefCafe.get(g.ref) ?? null : null;
      return { ref: g.ref, cantidad: g.cantidad, unidad: g.unidad, item, costo: item ? costoIngrediente(item, g.cantidad, g.unidad) : null };
    });
    const total = lineas.reduce((t, l) => t + (l.costo ?? 0), 0);
    const deAt = lineas.filter((l) => esAtelier(l.ref) && l.costo != null && l.costo > 0);
    const compraTotal = deAt.reduce((t, l) => t + l.costo!, 0);
    // Solo si casi todo es de Atelier (> 50%): un sánguche con un pan de Atelier no es «el viaje del pan».
    if (total <= 0 || compraTotal / total <= 0.5) continue;
    const principal = deAt.reduce((a, b) => (b.costo! > a.costo! ? b : a));
    const unidadCafe = porRefCafe.get(ref)?.costo ?? null;
    const costoUnidad = unidadCafe != null && unidadCafe > 0 ? unidadCafe : total / Math.max(1, r.detalle.rendimiento ?? 1);
    // Lo de la receta entera se reparte en la unidad vendida en la misma proporción (respeta rendimiento y merma).
    const k = costoUnidad / total;
    const compra = compraTotal * k;
    const insumosAt = deAt.reduce((t, l) => {
      const ins = d.insumosAtelier(l.ref!);
      const interno = l.item!.costo;
      return t + (ins != null && interno > 0 ? (l.costo! * ins) / interno : l.costo!);
    }, 0) * k;
    const agrega = costoUnidad - compra;
    const unidadesPrincipal = principal.item!.unidad === "und" ? principal.cantidad : 1;
    const porciones = Math.max(1, Math.round(((r.detalle.rendimiento ?? 1) / Math.max(unidadesPrincipal, 1e-9)) * 100) / 100);
    const v = viajeDe(principal.ref!, principal.item!.nombre);
    v.formatos.push({
      ref, nombre: c.nombreCarta ?? c.nombre, seccion: c.seccion ?? null, porciones,
      compra: r2(compra), agrega: r2(agrega),
      cafeteria: paso(costoUnidad, c.precio), grupo: paso(insumosAt + agrega, c.precio),
      porUnidadAtelier: r2(c.precio * porciones),
      metaCafeteria: METAS.foodCostAtelierEnCarta,
    });
    conReceta.add(ref);
  }

  // B) Lo de Atelier que la cafetería vende tal cual (alfajor, pie, empanada): su ref en la carta es AT-.
  for (const c of d.carta) {
    if (!esAtelier(c.ref) || conReceta.has(c.ref) || !c.seccion || !c.precio || c.precio <= 0 || !(c.costo > 0)) continue;
    const insumos = d.insumosAtelier(c.ref) ?? c.costoInsumos ?? null;
    const v = viajeDe(c.ref, c.nombre);
    v.formatos.push({
      ref: c.ref, nombre: c.nombreCarta ?? c.nombre, seccion: c.seccion ?? null, porciones: 1,
      compra: r2(c.costo), agrega: 0,
      cafeteria: paso(c.costo, c.precio), grupo: paso(insumos != null && insumos > 0 ? insumos : c.costo, c.precio),
      porUnidadAtelier: r2(c.precio),
      metaCafeteria: METAS.foodCostAtelierEnCarta,
    });
  }

  return [...viajes.values()]
    .filter((v) => v.formatos.length > 0)
    .map((v) => ({ ...v, formatos: v.formatos.sort((a, b) => a.porciones - b.porciones || a.nombre.localeCompare(b.nombre, "es")) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * Lo que deja UNA unidad de Atelier según cómo la venda la cafetería (pedido de Jahnn, 11-dic-2026: «entera a
 * S/ 85 o en 8 porciones a S/ 12»). `precio` = el de una venta (la entera, o una porción) para simular.
 */
export type ResultadoFormato = { venta: number; costo: number; gana: number; margen: number; foodCost: number; ganaGrupo: number };
export function simularFormato(f: FormatoViaje, precio: number): ResultadoFormato {
  const venta = r2(precio * f.porciones);
  const costo = r2(f.cafeteria.costo * f.porciones);
  const fc = venta > 0 ? costo / venta : 0;
  return { venta, costo, gana: r2(venta - costo), margen: 1 - fc, foodCost: fc, ganaGrupo: r2(venta - f.grupo.costo * f.porciones) };
}

/**
 * Los viajes a partir de lo que ya se leyó (11-dic-2026): la ficha lee lo mismo y arma el suyo sin otra consulta.
 * insumos de Atelier = el de la carta (también lo creado en el sistema, AT-S00x) o el de su receta.
 */
export function viajesDesdeCatalogos(carta: CostoCarta[], cafe: { recetas: RecetaSistema[]; efectivo: CostoPreparacion[] }, atelier: CostoPreparacion[]): ViajeProducto[] {
  const insCarta = new Map(carta.filter((c) => c.ref.startsWith("AT-") && (c.costoInsumos ?? 0) > 0).map((c) => [c.ref, c.costoInsumos!]));
  const insReceta = new Map<string, number>();
  const nombres = new Map<string, string>();
  for (const i of atelier) {
    if (i.tipo === "insumo") continue;
    const ref = i.reemplaza ?? i.ref;
    if (i.costo > 0) insReceta.set(ref, i.costo);
    nombres.set(ref, i.nombre);
  }
  return armarViajes({
    carta, recetas: cafe.recetas, cafeteria: cafe.efectivo,
    insumosAtelier: (ref) => insCarta.get(ref) ?? insReceta.get(ref) ?? null,
    nombreAtelier: (ref) => nombres.get(ref) ?? null,
  });
}
