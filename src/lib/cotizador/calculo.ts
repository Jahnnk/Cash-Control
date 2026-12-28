/**
 * Cotizador de grupos · CÁLCULO (puro, con Decimal). 27-dic-2026, especificación de Jahnn.
 *
 *   REGULAR    suma de precios de carta; con opciones es un rango (la combinación más barata y la más cara).
 *   SUGERIDO   regular más bajo × (1 − descuento del tamaño), al sol entero más cercano. Nunca menos que el mínimo.
 *   MÍNIMO     costo de la combinación MÁS CARA ÷ (1 − margen mínimo) × (1 + impuesto), al sol entero hacia arriba.
 *   QUEDA      precio ÷ (1 + impuesto) − costo.
 *   TOTAL      un grupo nunca paga menos en total que el grupo más grande del tramo anterior (31 no pagan menos que 30).
 *
 * Un producto sin costo NO vale cero: deja el mínimo y el margen en null.
 * `interno` trae costos y ganancia: solo dirección (lib/cotizador/vista.ts decide qué sale del servidor).
 */

import Decimal from "decimal.js";
import type { Tramo } from "./config";

export type OpcionCalculo = { ref: string; nombre: string; precio: number; costo: number | null };
export type ParteCalculo = { nombre: string; unidades: number; opciones: OpcionCalculo[] };

export type Interno = {
  costoMin: number; costoMax: number;
  /** Lo que queda por persona y por grupo: peor caso (combinación más cara) y mejor caso. */
  quedaMin: number; quedaMax: number;
  quedaGrupoMin: number; quedaGrupoMax: number;
  /** % del precio sin impuesto, en el peor y en el mejor caso. */
  margenMin: number; margenMax: number;
};

export type Resultado = {
  combinaciones: number;
  regularMin: number;
  regularMax: number;
  descuentoMax: number;
  sugerido: number;
  /** null = falta el costo de algún producto. */
  minimo: number | null;
  /** El mínimo subió por la regla del total del tramo anterior, no por el margen. */
  minimoPorTramo: boolean;
  /** El sugerido por descuento quedó por debajo del mínimo y se subió. */
  limitado: boolean;
  noPermiteDescuento: boolean;
  precio: number;
  descuentoAplicado: number;
  total: number;
  sinCosto: string[];
  interno: Interno | null;
};

const D = (n: number | string) => new Decimal(n);
const n2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
const n4 = (d: Decimal) => d.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();

export function tramoDe(tramos: Tramo[], personas: number): number {
  let i = 0;
  for (let k = 0; k < tramos.length; k++) if (personas >= tramos[k].desde) i = k;
  return i;
}

/** Suma, por persona, del valor más bajo y del más alto de cada parte. null si a alguna opción le falta el valor. */
function rango(partes: ParteCalculo[], valor: (o: OpcionCalculo) => number | null): { min: Decimal; max: Decimal } | null {
  let min = D(0), max = D(0);
  for (const p of partes) {
    const v = p.opciones.map(valor);
    if (v.some((x) => x === null)) return null;
    const xs = v as number[];
    min = min.plus(D(Math.min(...xs)).times(p.unidades));
    max = max.plus(D(Math.max(...xs)).times(p.unidades));
  }
  return { min, max };
}

export function calcular(e: {
  partes: ParteCalculo[]; personas: number; tasa: number; tramos: Tramo[]; margenMinimo: number;
  /** El precio escrito a mano; sin él, el sugerido. */
  precio?: number | null;
}): Resultado {
  const regular = rango(e.partes, (o) => o.precio)!;
  const costo = rango(e.partes, (o) => (o.costo !== null && o.costo > 0 ? o.costo : null));
  const conImpuesto = D(1).plus(e.tasa);
  const minimoMargen = costo
    ? costo.max.div(D(1).minus(D(e.margenMinimo).div(100))).times(conImpuesto).ceil()
    : null;

  /** Precio por persona de un grupo de n, con el mínimo y la regla del total aplicados tramo por tramo. */
  const precioDe = (n: number): { precio: Decimal; crudo: Decimal; piso: Decimal } => {
    const i = tramoDe(e.tramos, n);
    const crudo = regular.min.times(D(1).minus(D(e.tramos[i].descuento).div(100))).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    let piso = D(0);
    if (i > 0) {
      const anterior = e.tramos[i].desde - 1;
      piso = precioDe(anterior).precio.times(anterior).div(n).ceil();
    }
    return { precio: Decimal.max(crudo, minimoMargen ?? 0, piso), crudo, piso };
  };

  const s = precioDe(e.personas);
  const minimo = minimoMargen ? Decimal.max(minimoMargen, s.piso) : null;
  const precio = e.precio !== null && e.precio !== undefined ? D(e.precio) : s.precio;
  const sinImpuesto = precio.div(conImpuesto);
  let interno: Interno | null = null;
  if (costo) {
    const peor = sinImpuesto.minus(costo.max), mejor = sinImpuesto.minus(costo.min);
    const pct = (q: Decimal) => (sinImpuesto.gt(0) ? n2(q.div(sinImpuesto).times(100)) : 0);
    interno = {
      costoMin: n4(costo.min), costoMax: n4(costo.max),
      quedaMin: n2(peor), quedaMax: n2(mejor),
      quedaGrupoMin: n2(peor.times(e.personas)), quedaGrupoMax: n2(mejor.times(e.personas)),
      margenMin: pct(peor), margenMax: pct(mejor),
    };
  }
  return {
    combinaciones: e.partes.reduce((t, p) => t * p.opciones.length, 1),
    regularMin: n2(regular.min), regularMax: n2(regular.max),
    descuentoMax: e.tramos[tramoDe(e.tramos, e.personas)].descuento,
    sugerido: s.precio.toNumber(),
    minimo: minimo ? minimo.toNumber() : null,
    minimoPorTramo: !!minimoMargen && s.piso.gt(minimoMargen),
    limitado: s.precio.gt(s.crudo),
    noPermiteDescuento: !!minimoMargen && minimoMargen.gt(regular.min),
    precio: n2(precio),
    descuentoAplicado: descuentoDe(regular.min, precio),
    total: n2(precio.times(e.personas)),
    sinCosto: [...new Set(e.partes.flatMap((p) => p.opciones.filter((o) => !(o.costo !== null && o.costo > 0)).map((o) => o.nombre)))],
    interno,
  };
}

/**
 * Precio por persona de un colaborador (28-dic-2026): el % sobre el regular más bajo, al céntimo y sin redondear al sol,
 * para que el % prometido sea exacto. null si el precio de grupo ya es igual o mejor: ahí el beneficio no agrega nada.
 */
export function precioColaborador(r: Pick<Resultado, "regularMin" | "sugerido">, porcentaje: number): number | null {
  const p = n2(D(r.regularMin).times(D(1).minus(D(porcentaje).div(100))));
  return p > 0 && p < r.sugerido ? p : null;
}

/** % de descuento de verdad contra el precio regular más bajo (un decimal). Nunca negativo. */
function descuentoDe(regularMin: Decimal, precio: Decimal): number {
  if (regularMin.lte(0) || precio.gte(regularMin)) return 0;
  return D(1).minus(precio.div(regularMin)).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber();
}

/** «15% (el máximo era 20%)». El redondeo al sol mueve el descuento unas décimas: se dice, no se esconde. */
export function textoDescuento(r: Pick<Resultado, "descuentoAplicado" | "descuentoMax" | "limitado" | "precio" | "sugerido">): string {
  const real = `${r.descuentoAplicado}%`;
  if (r.descuentoAplicado === r.descuentoMax) return real;
  if (r.precio === r.sugerido && !r.limitado) return `${real} (${r.descuentoMax}% redondeado al sol entero)`;
  return `${real} (el máximo era ${r.descuentoMax}%)`;
}

/** IGV que ya va dentro de un total. */
export const impuestoIncluido = (total: number, tasa: number) => n2(D(total).minus(D(total).div(D(1).plus(tasa))));

export type Elecciones = Record<string, number>[];
type ParteConRefs = { nombre: string; unidades: number; opciones: { ref: string; nombre: string }[] };

/** Las elecciones cuadran si en cada parte suman las personas. Devuelve el primer error, o null. */
export function validarElecciones(partes: ParteConRefs[], elecciones: Elecciones, personas: number): string | null {
  if (!Array.isArray(elecciones) || elecciones.length !== partes.length) return "Faltan las cantidades de alguna parte del combo.";
  for (let i = 0; i < partes.length; i++) {
    const refs = new Set(partes[i].opciones.map((o) => o.ref));
    let suma = 0;
    for (const [ref, n] of Object.entries(elecciones[i] ?? {})) {
      if (!refs.has(ref)) return `Hay un producto que no es de «${partes[i].nombre}».`;
      if (!Number.isInteger(n) || n < 0) return "Las cantidades son números enteros.";
      suma += n;
    }
    if (suma !== personas) return `«${partes[i].nombre}» suma ${suma} y deben ser ${personas} personas.`;
  }
  return null;
}

/** Productos y cantidades para cocina: personas × unidades, juntando el mismo producto de varias partes. */
export function listaCocina(partes: ParteConRefs[], elecciones: Elecciones): { ref: string; nombre: string; cantidad: number }[] {
  const m = new Map<string, { ref: string; nombre: string; cantidad: number }>();
  partes.forEach((p, i) => {
    for (const o of p.opciones) {
      const n = (elecciones[i]?.[o.ref] ?? 0) * p.unidades;
      if (n <= 0) continue;
      const ya = m.get(o.ref);
      if (ya) ya.cantidad += n; else m.set(o.ref, { ref: o.ref, nombre: o.nombre, cantidad: n });
    }
  });
  return [...m.values()];
}

/** Lo que queda de verdad con lo que eligió cada persona, a los costos guardados. null si falta un costo. */
export function quedaReal(
  partes: ParteConRefs[], elecciones: Elecciones, costos: Record<string, number | null>, total: number, tasa: number,
): { costo: number; queda: number; margen: number } | null {
  let costo = D(0);
  for (const l of listaCocina(partes, elecciones)) {
    const c = costos[l.ref];
    if (c === null || c === undefined || c <= 0) return null;
    costo = costo.plus(D(c).times(l.cantidad));
  }
  const neto = D(total).div(D(1).plus(tasa));
  const queda = neto.minus(costo);
  return { costo: n2(costo), queda: n2(queda), margen: neto.gt(0) ? n2(queda.div(neto).times(100)) : 0 };
}
