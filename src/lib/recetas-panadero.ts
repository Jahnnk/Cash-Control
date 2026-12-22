/**
 * Recetas de panes y focaccias en «% panadero» · MOTOR (puro).
 *
 * Pedido de Jahnn (26-nov-2026), caso real: Luis cambió el peso de la focaccia a 1,520 g de masa cruda por bandeja.
 * En la hoja de producción de Luis cada insumo es «(masa ÷ peso por bandeja) × 1,043.75 × %»: la harina base
 * (1,043.75) estaba escrita a mano, así que el 1,520 se cancelaba y la hoja seguía haciendo 2,022 g por bandeja.
 *
 * Aquí la harina base NO se escribe: sale del peso de masa y de la suma de los %:
 *   harina base = peso de masa × 100 ÷ suma de los %
 *   gramos de un insumo = harina base × su % ÷ 100   (todos juntos suman el peso de masa)
 * Las cantidades guardadas son las de UNA bandeja; la calculadora de producción las multiplica.
 * Los ingredientes sin % (toppings, bolsas) van con su cantidad fija por bandeja y no son parte de la masa.
 */

import type { DetalleReceta, Ingrediente } from "@/lib/costos-preparaciones";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Las recetas de Producción conectadas (0, 1 o varias). */
export function idsProduccion(p: { produccion?: number | number[] | null } | null | undefined): number[] {
  const v = p?.produccion;
  return (Array.isArray(v) ? v : v != null ? [v] : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

export const esPanadero = (d: Pick<DetalleReceta, "panadero">): boolean => !!d.panadero && d.panadero.pesoMasa > 0;
export const enMasa = (i: Pick<Ingrediente, "pct">): boolean => typeof i.pct === "number" && i.pct > 0;

/** Suma de los % de la masa (la focaccia V4: 193.6). */
export const sumaPct = (d: DetalleReceta): number => d.ingredientes.reduce((s, i) => s + (enMasa(i) ? i.pct! : 0), 0);

/** Gramos de harina de 1 bandeja (el 100%). null si no hay %. */
export function harinaBase(d: DetalleReceta): number | null {
  const suma = sumaPct(d);
  return esPanadero(d) && suma > 0 ? (d.panadero!.pesoMasa * 100) / suma : null;
}

/** La receta con las cantidades de 1 bandeja calculadas desde los % (en g, o ml para líquidos). */
export function aplicarPanadero(d: DetalleReceta): DetalleReceta {
  const base = harinaBase(d);
  if (base === null) return d;
  return {
    ...d,
    ingredientes: d.ingredientes.map((i) => (enMasa(i)
      ? { ...i, unidad: i.unidad === "ml" || i.unidad === "l" ? "ml" : "g", cantidad: r2((base * i.pct!) / 100) }
      : { ...i, pct: null })),
  };
}

export type LineaProduccion = { nombre: string; unidad: string; cantidad: number; pct: number | null };

/** Lo que Luis pesa para N bandejas. */
export function produccion(d: DetalleReceta, bandejas: number): { lineas: LineaProduccion[]; masa: number } {
  const n = Number.isFinite(bandejas) && bandejas > 0 ? bandejas : 0;
  const a = aplicarPanadero(d);
  const lineas = a.ingredientes.map((i) => ({ nombre: i.nombre, unidad: i.unidad, cantidad: i.cantidad * n, pct: enMasa(i) ? i.pct! : null }));
  return { lineas, masa: (d.panadero?.pesoMasa ?? 0) * n };
}

/** Lo que falta para guardar una receta en % panadero. */
export function erroresPanadero(d: DetalleReceta): string[] {
  if (!d.panadero) return [];
  const e: string[] = [];
  if (!(d.panadero.pesoMasa > 0)) e.push("Pon el peso de masa de una bandeja (en gramos).");
  if (d.panadero.piezas !== null && !(d.panadero.piezas > 0)) e.push("Las piezas por bandeja tienen que ser más de 0.");
  if (!d.ingredientes.some(enMasa)) e.push("Pon el % de cada insumo de la masa (la harina es 100%).");
  for (const i of d.ingredientes) if (enMasa(i) && i.unidad === "und") e.push(`"${i.nombre}": va por unidad; no puede llevar %.`);
  return e;
}

/** Lo que lee la app de Producción de cada receta conectada (ver app/api/recetas-panadero). */
export type RecetaParaProduccion = {
  ref: string;
  nombre: string;
  /** Id de la receta en Producción. */
  produccion: number;
  /** Gramos de masa cruda de la pieza base (la bandeja de focaccia: 1,520). */
  pesoMasa: number;
  /** Harina de la pieza base = pesoMasa × 100 ÷ suma de %. */
  harinaBase: number;
  /** Solo la masa (las filas con %), en orden. `prod` = insumo de Producción (null si no existe allá). */
  lineas: { prod: number | null; nombre: string; pct: number }[];
  actualizadoPor: string | null;
  actualizadoEl: string;
};

export function recetasParaProduccion(filas: { id: number; nombre: string; detalle: DetalleReceta; por: string | null; el: string }[]): RecetaParaProduccion[] {
  const out: RecetaParaProduccion[] = [];
  for (const f of filas) {
    const d = f.detalle;
    const base = harinaBase(d);
    if (base === null) continue;
    for (const produccion of idsProduccion(d.panadero)) {
      out.push({
        ref: `REC:${f.id}`, nombre: f.nombre, produccion, pesoMasa: d.panadero!.pesoMasa,
        harinaBase: Math.round(base * 100) / 100,
        lineas: d.ingredientes.filter(enMasa).map((i) => ({ prod: i.prod ?? null, nombre: i.nombre, pct: i.pct! })),
        actualizadoPor: f.por, actualizadoEl: String(f.el),
      });
    }
  }
  return out;
}

/** `uso` y `cdta` (22-dic-2026) solo viajan si la fila los tiene: «sartén», y los gramos de 1 cucharadita. */
export type LineaDirecta = { prod: number | null; nombre: string; cantidad: number; uso?: string; cdta?: number };
type LineaAbierta = { prod: number | null; nombre: string; g: number; ref: string; uso?: string; cdta?: number };

/** Lo que solo sirve para mostrar la fila en la hoja. */
const muestra = (i: Pick<Ingrediente, "uso" | "cdta">): { uso?: string; cdta?: number } => ({
  ...(i.uso?.trim() ? { uso: i.uso.trim() } : {}),
  ...(Number(i.cdta) > 0 ? { cdta: Number(i.cdta) } : {}),
});

/** Lo que lee Producción de cada receta en GRAMOS conectada (21-dic-2026, croissant). */
export type RecetaDirectaParaProduccion = {
  ref: string;
  nombre: string;
  /** Id de la receta en Producción. */
  produccion: number;
  /** Producción guarda los gramos por UNIDAD: los de un producto se dividen por esto (8 croissants por masa). */
  porUnidad: number;
  /** Cada insumo, en g (o ml, o und) por unidad. `prod` = insumo de Producción (null si no existe allá). */
  lineas: LineaDirecta[];
  actualizadoPor: string | null;
  actualizadoEl: string;
};

/** kg y l pasan a g y ml; g, ml y und quedan igual. */
const aGramos = (cantidad: number, unidad: string) => (unidad === "kg" || unidad === "l" ? cantidad * 1000 : cantidad);

/**
 * Una línea sin pareja en Producción que es otra receta de aquí (el relleno de una empanada) se ABRE en sus insumos,
 * en proporción a lo que pesa: 1,170 g de relleno que pesa 1,170 g aportan cada insumo entero (21-dic-2026).
 * Producción tiene la empanada con los insumos del relleno sueltos. Hasta 5 niveles.
 */
function abrir(
  lineas: LineaAbierta[],
  recetas: Map<number, DetalleReceta>,
  nivel = 0
): LineaAbierta[] {
  if (nivel >= 5) return lineas;
  return lineas.flatMap((l) => {
    const m = /^REC:(\d+)$/.exec(l.ref);
    const sub = l.prod === null && m ? recetas.get(Number(m[1])) : undefined;
    if (!sub) return [l];
    const peso = sub.ingredientes.reduce((s, i) => s + aGramos(i.cantidad, i.unidad), 0);
    if (!(peso > 0)) return [l];
    const partes = sub.ingredientes.map((i) => ({
      prod: i.prod ?? null, nombre: i.nombre, ref: i.ref ?? "", g: (aGramos(i.cantidad, i.unidad) * l.g) / peso, ...muestra(i),
    }));
    return abrir(partes, recetas, nivel + 1);
  });
}

/**
 * Recetas en gramos conectadas. Un PRODUCTO (el croissant) se reparte por su rendimiento: Producción guarda lo de
 * 1 croissant. Una PREPARACIÓN (la masa, el empaste) va tal cual: allá es lo de 1 tanda. `filas` pueden ser todas
 * las recetas: salen solo las conectadas, y las demás sirven para abrir los rellenos.
 */
export function recetasDirectasParaProduccion(
  filas: { id: number; nombre: string; tipo: string; detalle: DetalleReceta; por: string | null; el: string }[]
): RecetaDirectaParaProduccion[] {
  const recetas = new Map(filas.map((f) => [f.id, f.detalle]));
  const out: RecetaDirectaParaProduccion[] = [];
  for (const f of filas) {
    const d = f.detalle;
    const produccion = Number(d.produccion);
    if (!Number.isInteger(produccion) || produccion <= 0 || esPanadero(d)) continue;
    const porUnidad = f.tipo === "producto" && d.rendimiento && d.rendimiento > 0 ? d.rendimiento : 1;
    const lineas = abrir(
      d.ingredientes.map((i) => ({ prod: i.prod ?? null, nombre: i.nombre, ref: i.ref ?? "", g: aGramos(i.cantidad, i.unidad), ...muestra(i) })),
      recetas
    );
    out.push({
      ref: `REC:${f.id}`, nombre: f.nombre, produccion, porUnidad,
      lineas: lineas.map((l) => ({ prod: l.prod, nombre: l.nombre, cantidad: Math.round((l.g / porUnidad) * 10000) / 10000, ...muestra(l) })),
      actualizadoPor: f.por, actualizadoEl: String(f.el),
    });
  }
  return out;
}
