/**
 * La meta de ventas contra los MISMOS DÍAS del año pasado (23-dic-2026, pedido de Jahnn).
 *
 * Si la sede cierra unos días este año (vacaciones), comparar contra el mes completo del año pasado engaña:
 * la meta sale «en rojo» aunque pida vender más por día. Aquí se quitan de la base esos mismos días.
 *
 * Sin base de datos (para probarla). Los cierres y las excepciones son datos: lib/comparacion-ventas-sql.ts.
 */

import { aumentoContra } from "@/lib/metas-avance";

/** Días seguidos en que una sede no atiende (fechas YYYY-MM-DD, las dos incluidas). */
export type CierreSede = { businessId: number; desde: string; hasta: string; motivo: string };

/** Meses del año pasado cuya venta por sede no sirve para medir crecimiento (YYYY-MM, los dos incluidos). */
export type SinComparacion = { businessId: number; mesDesde: string; mesHasta: string; motivo: string };

export type ComparacionVentas =
  /** Sin cierres: contra el mes completo, un solo porcentaje. */
  | { tipo: "mes"; base: number | null; pct: number | null }
  /** Con cierres: el principal contra los mismos días; el secundario contra el mes completo. */
  | { tipo: "mismos_dias"; base: number; pct: number | null; pctMesCompleto: number | null }
  /** Con cierres, pero faltan ventas diarias del año pasado: no se inventa la base. */
  | { tipo: "sin_base"; faltan: string[]; pctMesCompleto: number | null }
  /** La venta del año pasado es un reparto, pero la sede ya tiene ritmo propio: se compara contra ese ritmo. */
  | { tipo: "ritmo"; base: number; pct: number | null; anio: string; diasAtencion: number }
  /** La venta del año pasado es un reparto y no hay ritmo con qué comparar. */
  | { tipo: "sin_comparacion"; motivo: string };

/** Menos que esto, hacia arriba o hacia abajo, es «igual a su ritmo». */
const IGUAL_PCT = 0.5;

/** La meta contra el ritmo de la sede. null si falta la meta. `porDia`: soles de más (o de menos, negativo) por día de atención. */
export function contraRitmo(meta: number | null, r: { base: number; diasAtencion: number }): { pct: number; igual: boolean; porDia: number } | null {
  if (meta === null || meta <= 0 || r.base <= 0 || r.diasAtencion <= 0) return null;
  const pct = ((meta - r.base) / r.base) * 100;
  return { pct, igual: Math.abs(pct) < IGUAL_PCT, porDia: (meta - r.base) / r.diasAtencion };
}

export type AtencionMes = { dias: number; motivo: string };

const diasDelMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
const fechaDe = (mes: string, dia: number) => `${mes}-${String(dia).padStart(2, "0")}`;
const cubre = (c: CierreSede, fecha: string) => c.desde <= fecha && fecha <= c.hasta;

/** Los días del mes (1–31) en que la sede está cerrada. */
export function diasCerrados(businessId: number, mes: string, cierres: CierreSede[]): Set<number> {
  const suyos = cierres.filter((c) => c.businessId === businessId);
  const out = new Set<number>();
  for (let d = 1; d <= diasDelMes(mes); d++) if (suyos.some((c) => cubre(c, fechaDe(mes, d)))) out.add(d);
  return out;
}

/** Cuántos días atiende la sede ese mes y por qué cierra. null = no tiene cierres. */
export function atencionDelMes(businessId: number, mes: string, cierres: CierreSede[]): AtencionMes | null {
  const cerrados = diasCerrados(businessId, mes, cierres);
  if (cerrados.size === 0) return null;
  const motivos = cierres
    .filter((c) => c.businessId === businessId && [...cerrados].some((d) => cubre(c, fechaDe(mes, d))))
    .map((c) => c.motivo.trim());
  return { dias: diasDelMes(mes) - cerrados.size, motivo: [...new Set(motivos)].join(" y ") };
}

export function compararVentas(p: {
  businessId: number;
  /** El mes de la meta y el mismo mes del año pasado (YYYY-MM). */
  mes: string;
  mesPasado: string;
  meta: number | null;
  /** La venta del mes completo que muestra la tarjeta (con la corrección a mano, si existe). */
  ventaMesCompleto: number | null;
  /** Fecha → venta de ese día del año pasado. Un día sin fila no está en el mapa. */
  ventasDiarias: Map<string, number>;
  cierres: CierreSede[];
  sinComparacion: SinComparacion[];
  /** Días del año pasado en que la sede no abrió: no tienen venta, y no es un dato que falte. */
  cerradosAnioPasado?: Set<string>;
  /** Lo que la sede vende a su ritmo en los días de atención del mes. Solo se usa si el año pasado es un reparto. */
  ritmo?: { monto: number; anio: string; diasAtencion: number } | null;
}): ComparacionVentas {
  const excepcion = p.sinComparacion.find((x) => x.businessId === p.businessId && x.mesDesde <= p.mesPasado && p.mesPasado <= x.mesHasta);
  if (excepcion && p.ritmo && p.ritmo.monto > 0) {
    return { tipo: "ritmo", base: p.ritmo.monto, pct: aumentoContra(p.meta, p.ritmo.monto), anio: p.ritmo.anio, diasAtencion: p.ritmo.diasAtencion };
  }
  if (excepcion) return { tipo: "sin_comparacion", motivo: excepcion.motivo };

  const pctMesCompleto = aumentoContra(p.meta, p.ventaMesCompleto);
  const cerrados = diasCerrados(p.businessId, p.mes, p.cierres);
  if (cerrados.size === 0) return { tipo: "mes", base: p.ventaMesCompleto, pct: pctMesCompleto };

  const cerradosPasado = diasCerrados(p.businessId, p.mesPasado, p.cierres);
  const faltan: string[] = [];
  let centimos = 0;
  // Solo días que existen en los dos meses (29 de febrero).
  for (let d = 1; d <= Math.min(diasDelMes(p.mes), diasDelMes(p.mesPasado)); d++) {
    if (cerrados.has(d)) continue;
    const fecha = fechaDe(p.mesPasado, d);
    const venta = p.ventasDiarias.get(fecha);
    if (venta !== undefined) centimos += Math.round(venta * 100);
    else if (!cerradosPasado.has(d) && !p.cerradosAnioPasado?.has(fecha)) faltan.push(fecha);
  }
  if (faltan.length > 0) return { tipo: "sin_base", faltan, pctMesCompleto };
  const base = centimos / 100;
  return { tipo: "mismos_dias", base, pct: aumentoContra(p.meta, base), pctMesCompleto };
}
